const admin = require("../config/firebase.config");
const db = admin.firestore();
const MenuModel = require("../models/menu.model");
const ResponseUtil = require("../utils/response.util");
const cache = require("../utils/cache.util");

const RESERVED_KEYS = new Set(["customizable", "custom", "scratch", "one-time", "onetime", "new"]);
const FIXED_FIELDS = ["name", "description", "badge", "sortOrder", "status", "price", "prices", "components", "allowedDeliveryDays", "menuTemplate", "allowCustomize", "features"];
const BUILDER_FIELDS = ["name", "description", "badge", "sortOrder", "status", "price", "prices", "features"];
const IN_USE_STATUSES = ["Active", "Pending"];

class PlanError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Copy only editable fields and coerce types; unknown fields are dropped. */
function sanitizePlanInput(body, kind, zones) {
  const fields = kind === "builder" ? BUILDER_FIELDS : FIXED_FIELDS;
  const out = {};
  for (const field of fields) {
    if (body[field] !== undefined) out[field] = body[field];
  }
  if (typeof out.name === "string") out.name = out.name.trim();
  if (typeof out.description === "string") out.description = out.description.trim().slice(0, 300);
  if (typeof out.badge === "string") out.badge = out.badge.trim().slice(0, 30);
  if (out.price !== undefined) out.price = Number(out.price);
  if (out.sortOrder !== undefined) out.sortOrder = Number(out.sortOrder);
  if (out.prices !== undefined) {
    if (!out.prices || typeof out.prices !== "object" || Array.isArray(out.prices)) {
      throw new PlanError(400, "Zone prices must be an object");
    }
    const prices = {};
    for (const [zone, value] of Object.entries(out.prices)) {
      if (!zones.includes(zone)) throw new PlanError(400, `Unknown city zone "${zone}"`);
      if (value === "" || value === null || value === undefined) continue;
      prices[zone] = Number(value);
    }
    out.prices = prices;
  }
  if (out.components !== undefined) {
    const c = out.components || {};
    out.components = {
      roti: Number(c.roti ?? 0),
      sabji: Number(c.sabji ?? 0),
      dal: Number(c.dal ?? 0),
      rice: Number(c.rice ?? 0),
      raitaFrequency: c.raitaFrequency ?? "none",
      saladFrequency: c.saladFrequency ?? "none",
      sweetDishFrequency: c.sweetDishFrequency ?? "none",
      saturdaySpecial: c.saturdaySpecial === true,
    };
  }
  if (out.allowedDeliveryDays !== undefined) {
    if (!Array.isArray(out.allowedDeliveryDays)) throw new PlanError(400, "Delivery days must be a list");
    const picked = out.allowedDeliveryDays.map((d) => String(d).toLowerCase());
    const invalid = picked.filter((d) => !MenuModel.DELIVERY_DAYS.includes(d));
    if (invalid.length) throw new PlanError(400, `Invalid delivery day: ${invalid.join(", ")}`);
    out.allowedDeliveryDays = MenuModel.DELIVERY_DAYS.filter((d) => picked.includes(d));
    if (!out.allowedDeliveryDays.length) throw new PlanError(400, "Pick at least one delivery day");
  }
  if (out.allowCustomize !== undefined) out.allowCustomize = out.allowCustomize === true;
  if (out.features !== undefined) {
    if (!Array.isArray(out.features)) throw new PlanError(400, "Features must be a list");
    out.features = out.features.map((f) => String(f).trim()).filter(Boolean).slice(0, 15);
  }
  return out;
}

/** Count Active/Pending subscriptions per plan key (direct plan or customized base plan). */
async function countSubscribers(config) {
  const snapshot = await db.collection("subscriptions").where("status", "in", IN_USE_STATUSES).get();
  const counts = {};
  for (const doc of snapshot.docs || []) {
    const sub = doc.data();
    const key = sub.planKey
      || MenuModel.resolvePlanKey(config, sub.customDetails?.basePlan || sub.planDetails?.basePlan)
      || MenuModel.resolvePlanKey(config, sub.plan);
    if (key) counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/** Read fresh config, apply a mutation, validate the full config and persist. */
async function saveConfig(mutate) {
  const config = JSON.parse(JSON.stringify(await MenuModel.getMenuConfig(true)));
  const result = mutate(config);
  let validated;
  try {
    validated = MenuModel.validateMenuConfig(config);
  } catch (err) {
    throw new PlanError(400, err.message);
  }
  await MenuModel.updateMenuConfig(validated);
  cache.delete("admin_today_deliveries");
  return { config: validated, result };
}

function handle(res, error, fallback) {
  if (error instanceof PlanError) return ResponseUtil.error(res, error.status, error.message);
  console.error(fallback, error);
  return ResponseUtil.error(res, 500, fallback, error);
}

class PlanController {
  static async listPlans(req, res) {
    try {
      const config = await MenuModel.getMenuConfig(true);
      const counts = await countSubscribers(config);
      const plans = Object.values(config.plans)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((plan) => ({ ...plan, subscriberCount: counts[plan.key] || 0 }));
      const zones = Object.entries(config.cityCategories || {}).map(([key, cat]) => ({ key, name: cat?.name || key }));
      ResponseUtil.send(res, 200, "Plans retrieved successfully", {
        plans,
        specialOfferings: config.specialOfferings,
        zones,
      });
    } catch (error) {
      handle(res, error, "Failed to retrieve plans");
    }
  }

  static async createPlan(req, res) {
    try {
      const body = req.body || {};
      const key = slugify(body.key || body.name);
      if (!key) throw new PlanError(400, "Plan name is required");
      if (RESERVED_KEYS.has(key)) throw new PlanError(400, `"${key}" is reserved, please choose another name`);
      const { config } = await saveConfig((cfg) => {
        if (cfg.plans[key]) throw new PlanError(409, `A plan with key "${key}" already exists`);
        const input = sanitizePlanInput(body, "fixed", Object.keys(cfg.cityCategories || {}));
        const maxOrder = Math.max(0, ...Object.values(cfg.plans).filter((p) => p.kind === "fixed").map((p) => p.sortOrder || 0));
        const now = new Date().toISOString();
        cfg.plans[key] = MenuModel.normalizePlans({
          [key]: { sortOrder: maxOrder + 10, status: "active", ...input, kind: "fixed", createdAt: now, updatedAt: now },
        })[key];
      });
      ResponseUtil.send(res, 201, "Plan created successfully", { plan: config.plans[key] });
    } catch (error) {
      handle(res, error, "Failed to create plan");
    }
  }

  static async updatePlan(req, res) {
    try {
      const { key } = req.params;
      const { config } = await saveConfig((cfg) => {
        const existing = cfg.plans[key];
        if (!existing) throw new PlanError(404, "Plan not found");
        const input = sanitizePlanInput(req.body || {}, existing.kind, Object.keys(cfg.cityCategories || {}));
        cfg.plans[key] = MenuModel.normalizePlans({
          [key]: { ...existing, ...input, key, kind: existing.kind, updatedAt: new Date().toISOString() },
        })[key];
      });
      ResponseUtil.send(res, 200, "Plan updated successfully", { plan: config.plans[key] });
    } catch (error) {
      handle(res, error, "Failed to update plan");
    }
  }

  static async setPlanStatus(req, res) {
    try {
      const { key } = req.params;
      const { status } = req.body || {};
      if (!MenuModel.PLAN_STATUSES.includes(status)) {
        throw new PlanError(400, `Status must be one of: ${MenuModel.PLAN_STATUSES.join(", ")}`);
      }
      const { config } = await saveConfig((cfg) => {
        if (!cfg.plans[key]) throw new PlanError(404, "Plan not found");
        cfg.plans[key] = { ...cfg.plans[key], status, updatedAt: new Date().toISOString() };
      });
      ResponseUtil.send(res, 200, `Plan ${status}`, { plan: config.plans[key] });
    } catch (error) {
      handle(res, error, "Failed to update plan status");
    }
  }

  static async deletePlan(req, res) {
    try {
      const { key } = req.params;
      const current = await MenuModel.getMenuConfig(true);
      const plan = current.plans?.[key];
      if (!plan) throw new PlanError(404, "Plan not found");
      if (plan.kind === "builder") {
        throw new PlanError(400, "Build Your Own cannot be deleted. Hide it instead.");
      }
      const inUse = (await countSubscribers(current))[key] || 0;
      if (inUse > 0) {
        throw new PlanError(409, `${plan.name} has ${inUse} active or pending subscription(s). Hide or archive it instead.`);
      }
      await saveConfig((cfg) => {
        delete cfg.plans[key];
      });
      ResponseUtil.send(res, 200, "Plan deleted successfully", { key });
    } catch (error) {
      handle(res, error, "Failed to delete plan");
    }
  }

  static async updateSpecialOffering(req, res) {
    try {
      const { offering } = req.params;
      const { name, status } = req.body || {};
      const { config } = await saveConfig((cfg) => {
        if (!cfg.specialOfferings?.[offering]) throw new PlanError(404, "Offering not found");
        if (name !== undefined && (typeof name !== "string" || !name.trim() || name.length > 60)) {
          throw new PlanError(400, "Name is required (max 60 characters)");
        }
        if (status !== undefined && !["active", "hidden"].includes(status)) {
          throw new PlanError(400, "Status must be active or hidden");
        }
        cfg.specialOfferings[offering] = {
          ...cfg.specialOfferings[offering],
          ...(name !== undefined ? { name: name.trim() } : {}),
          ...(status !== undefined ? { status } : {}),
        };
      });
      ResponseUtil.send(res, 200, "Offering updated successfully", { offering: config.specialOfferings[offering] });
    } catch (error) {
      handle(res, error, "Failed to update offering");
    }
  }

  // =========================================================================
  // DYNAMIC DELIVERY ZONES CRUD
  // =========================================================================

  static async listZones(req, res) {
    try {
      const config = await MenuModel.getMenuConfig(true);
      const fixedPlans = Object.values(config.plans || {})
        .filter((p) => p.kind === "fixed")
        .sort((a, b) => (a.sortOrder ?? 500) - (b.sortOrder ?? 500));

      const zones = Object.entries(config.cityCategories || {}).map(([key, cat]) => {
        const planPrices = { ...(cat?.planPrices || {}) };
        for (const p of fixedPlans) {
          const resolved = MenuModel.resolvePlanPrice(config, p.key, key);
          if (resolved !== undefined) planPrices[p.key] = resolved;
        }
        return {
          key,
          name: cat?.name || key,
          cities: Array.isArray(cat?.cities) ? cat.cities : [],
          deliveryFeeSettings: {
            minAmountForFreeDelivery: Number(cat?.deliveryFeeSettings?.minAmountForFreeDelivery ?? 150),
            deliveryFee: Number(cat?.deliveryFeeSettings?.deliveryFee ?? 15),
            deliveryFeePerSelectedDay: cat?.deliveryFeeSettings?.deliveryFeePerSelectedDay !== undefined
              ? Number(cat.deliveryFeeSettings.deliveryFeePerSelectedDay)
              : Number(((Number(cat?.deliveryFeeSettings?.deliveryFee ?? 15)) / 6).toFixed(2)),
          },
          planPrices,
        };
      });

      ResponseUtil.send(res, 200, "Zones retrieved successfully", {
        zones,
        plans: fixedPlans.map((p) => ({ key: p.key, name: p.name, price: p.price, status: p.status })),
      });
    } catch (error) {
      handle(res, error, "Failed to retrieve delivery zones");
    }
  }

  static sanitizeZoneInput(body = {}) {
    const out = {};
    if (body.name !== undefined) {
      if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 60) {
        throw new PlanError(400, "Zone name is required (max 60 characters)");
      }
      out.name = body.name.trim();
    }
    if (body.cities !== undefined) {
      if (!Array.isArray(body.cities)) throw new PlanError(400, "Cities must be a list");
      const seen = new Set();
      out.cities = [];
      for (const raw of body.cities) {
        const trimmed = String(raw || "").trim();
        const norm = MenuModel.normalizeCityName(trimmed);
        if (norm && !seen.has(norm)) {
          seen.add(norm);
          out.cities.push(trimmed);
        }
      }
    }
    if (body.deliveryFeeSettings !== undefined) {
      const s = body.deliveryFeeSettings || {};
      const minFree = Number(s.minAmountForFreeDelivery ?? 150);
      const perDay = s.deliveryFeePerSelectedDay !== undefined ? Number(s.deliveryFeePerSelectedDay) : undefined;
      const flat = s.deliveryFee !== undefined ? Number(s.deliveryFee) : (perDay !== undefined ? Number((perDay * 6).toFixed(2)) : 15);
      if (!Number.isFinite(minFree) || minFree < 0) throw new PlanError(400, "Free delivery threshold must be 0 or greater");
      if (perDay !== undefined && (!Number.isFinite(perDay) || perDay < 0)) throw new PlanError(400, "Daily delivery rate must be 0 or greater");
      if (!Number.isFinite(flat) || flat < 0) throw new PlanError(400, "Delivery fee must be 0 or greater");
      out.deliveryFeeSettings = {
        minAmountForFreeDelivery: minFree,
        deliveryFee: flat,
        ...(perDay !== undefined ? { deliveryFeePerSelectedDay: perDay } : {}),
      };
    }
    if (body.planPrices !== undefined) {
      if (!body.planPrices || typeof body.planPrices !== "object" || Array.isArray(body.planPrices)) {
        throw new PlanError(400, "Zone plan prices must be an object");
      }
      const planPrices = {};
      for (const [planKey, val] of Object.entries(body.planPrices)) {
        if (val === "" || val === null || val === undefined) continue;
        const num = Number(val);
        if (!Number.isFinite(num) || num < 0 || num > 100000) {
          throw new PlanError(400, `Invalid price for plan "${planKey}"`);
        }
        planPrices[planKey] = num;
      }
      out.planPrices = planPrices;
    }
    return out;
  }

  static async createZone(req, res) {
    try {
      const body = req.body || {};
      const key = slugify(body.key || body.name);
      if (!key) throw new PlanError(400, "Zone name is required");
      const input = PlanController.sanitizeZoneInput(body);
      if (!input.name) throw new PlanError(400, "Zone name is required");

      const { config } = await saveConfig((cfg) => {
        cfg.cityCategories = cfg.cityCategories || {};
        if (cfg.cityCategories[key]) throw new PlanError(409, `A zone with key "${key}" already exists`);
        const planPrices = { customizableBase: 0, ...(input.planPrices || {}) };
        cfg.cityCategories[key] = {
          name: input.name,
          cities: input.cities || [],
          deliveryFeeSettings: input.deliveryFeeSettings || { minAmountForFreeDelivery: 150, deliveryFee: 15, deliveryFeePerSelectedDay: 2.5 },
          planPrices,
        };
        // Sync per-plan zone prices onto each fixed plan
        for (const [planKey, price] of Object.entries(planPrices)) {
          if (cfg.plans?.[planKey]?.kind === "fixed") {
            cfg.plans[planKey].prices = { ...(cfg.plans[planKey].prices || {}), [key]: price };
          }
        }
      });

      ResponseUtil.send(res, 201, "Delivery zone created successfully", {
        zone: { key, ...config.cityCategories[key] },
      });
    } catch (error) {
      handle(res, error, "Failed to create delivery zone");
    }
  }

  static async updateZone(req, res) {
    try {
      const { key } = req.params;
      const input = PlanController.sanitizeZoneInput(req.body || {});
      const { config } = await saveConfig((cfg) => {
        const existing = cfg.cityCategories?.[key];
        if (!existing) throw new PlanError(404, "Delivery zone not found");
        const mergedPlanPrices = input.planPrices !== undefined
          ? { ...(existing.planPrices || {}), ...input.planPrices }
          : (existing.planPrices || {});
        cfg.cityCategories[key] = {
          ...existing,
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.cities !== undefined ? { cities: input.cities } : {}),
          ...(input.deliveryFeeSettings !== undefined ? { deliveryFeeSettings: input.deliveryFeeSettings } : {}),
          planPrices: mergedPlanPrices,
        };
        // Sync per-plan zone prices onto each fixed plan
        if (input.planPrices !== undefined) {
          for (const [planKey, price] of Object.entries(input.planPrices)) {
            if (cfg.plans?.[planKey]?.kind === "fixed") {
              cfg.plans[planKey].prices = { ...(cfg.plans[planKey].prices || {}), [key]: price };
            }
          }
        }
      });

      ResponseUtil.send(res, 200, "Delivery zone updated successfully", {
        zone: { key, ...config.cityCategories[key] },
      });
    } catch (error) {
      handle(res, error, "Failed to update delivery zone");
    }
  }

  static async deleteZone(req, res) {
    try {
      const { key } = req.params;
      await saveConfig((cfg) => {
        const categories = cfg.cityCategories || {};
        if (!categories[key]) throw new PlanError(404, "Delivery zone not found");
        if (Object.keys(categories).length <= 1) {
          throw new PlanError(400, "At least one delivery zone must remain active");
        }
        delete cfg.cityCategories[key];
        for (const plan of Object.values(cfg.plans || {})) {
          if (plan?.prices && plan.prices[key] !== undefined) {
            delete plan.prices[key];
          }
        }
      });
      ResponseUtil.send(res, 200, "Delivery zone deleted successfully", { key });
    } catch (error) {
      handle(res, error, "Failed to delete delivery zone");
    }
  }
}

PlanController.slugify = slugify;
PlanController.sanitizePlanInput = sanitizePlanInput;
module.exports = PlanController;

