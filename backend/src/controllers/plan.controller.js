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
}

PlanController.slugify = slugify;
PlanController.sanitizePlanInput = sanitizePlanInput;
module.exports = PlanController;

