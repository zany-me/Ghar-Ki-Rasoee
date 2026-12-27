 const mockSubDocs = [];
const mockMenuState = { doc: null };

jest.mock("../src/config/firebase.config", () => ({
  firestore: () => ({
    collection: (name) => {
      if (name === "metadata") {
        return {
          doc: () => ({
            get: async () => ({
              exists: Boolean(mockMenuState.doc),
              data: () => JSON.parse(JSON.stringify(mockMenuState.doc)),
            }),
            set: async (data) => {
              mockMenuState.doc = JSON.parse(JSON.stringify(data));
            },
          }),
        };
      }
      if (name === "subscriptions") {
        return {
          where: () => ({
            get: async () => ({
              docs: mockSubDocs.map((d) => ({ data: () => d })),
            }),
          }),
        };
      }
      return {
        doc: () => ({ get: async () => ({ exists: false }), set: async () => {} }),
        where: () => ({ get: async () => ({ docs: [], empty: true }) }),
      };
    },
  }),
}));

const MenuModel = require("../src/models/menu.model");
const PlanController = require("../src/controllers/plan.controller");

function makeRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

function seedMenuConfig() {
  MenuModel.clearCache();
  mockSubDocs.length = 0;
  mockMenuState.doc = {
    plans: {
      basic: { name: "Basic", price: 150, features: ["4 Tawa Roti"] },
      standard: { name: "Standard", price: 190, features: ["8 Tawa Roti"] },
      premium: { name: "Premium", price: 220, features: ["8 Tawa Roti"] },
      customizable: { name: "Build Your Own Plan", price: 200, features: ["Custom"] },
    },
    weeklyMenus: {
      basic: { monday: { sabziOptions: ["Chole"], roti: 4 } },
      standard: { monday: { sabziSet1: ["Mix Veg"], sabziSet2: ["Chole"], roti: 8 } },
      premium: { monday: { sabziSet1: ["Mix Veg"], sabziSet2: ["Chole"], roti: 8 }, saturday: { isSaturdaySpecial: true } },
    },
    customPricingConfig: MenuModel.defaultSubscriptionPricing,
    deliveryFeeSettings: { minAmountForFreeDelivery: 150, deliveryFee: 15 },
    cityCategories: {
      local: {
        name: "Local Cities",
        cities: ["Vancouver", "Burnaby"],
        deliveryFeeSettings: { minAmountForFreeDelivery: 150, deliveryFee: 15 },
        planPrices: { basic: 150, standard: 190, premium: 220, customizableBase: 100 },
      },
      far: {
        name: "Far Cities",
        cities: ["Abbotsford", "Surrey"],
        deliveryFeeSettings: { minAmountForFreeDelivery: 200, deliveryFee: 25 },
        planPrices: { basic: 180, standard: 220, premium: 250, customizableBase: 120 },
      },
    },
  };
}

describe("Dynamic Subscription Plans", () => {
  beforeEach(() => {
    seedMenuConfig();
  });

  describe("MenuModel schema, migration & pricing", () => {
    it("migrates legacy plans idempotently with key, status, components, and schedule", async () => {
      const cfg = await MenuModel.getMenuConfig(true);
      expect(cfg.plans.basic).toMatchObject({
        key: "basic",
        kind: "fixed",
        status: "active",
        menuTemplate: "basic",
        allowCustomize: true,
        allowedDeliveryDays: MenuModel.DELIVERY_DAYS,
        components: expect.objectContaining({ roti: 4, sabji: 1, raitaFrequency: "threePerWeek" }),
      });
      expect(cfg.plans.customizable).toMatchObject({ key: "customizable", kind: "builder", status: "active" });

      const twice = MenuModel.normalizePlans(cfg.plans);
      expect(twice).toEqual(cfg.plans);
    });

    it("resolves zone prices with per-plan override > legacy cityCategories > default price", async () => {
      const cfg = await MenuModel.getMenuConfig(true);
      expect(MenuModel.resolvePlanPrice(cfg, "standard", "far")).toBe(220);

      cfg.plans["median-plan"] = MenuModel.normalizePlans({
        "median-plan": {
          name: "Median Plan",
          price: 170,
          prices: { local: 170, far: 195 },
          components: { roti: 6, sabji: 2, dal: 0, rice: 1, raitaFrequency: "threePerWeek", saladFrequency: "none", sweetDishFrequency: "none", saturdaySpecial: false },
        },
      })["median-plan"];

      expect(MenuModel.resolvePlanPrice(cfg, "median-plan", "local")).toBe(170);
      expect(MenuModel.resolvePlanPrice(cfg, "median-plan", "far")).toBe(195);
      expect(MenuModel.resolvePlanPrice(cfg, "median-plan", null)).toBe(170);
    });

    it("quotes an admin-created dynamic plan with restricted delivery days and rejects disallowed days", async () => {
      const cfg = await MenuModel.getMenuConfig(true);
      cfg.plans["weekday-optimise"] = MenuModel.normalizePlans({
        "weekday-optimise": {
          name: "Optimise Plan",
          price: 175,
          prices: { local: 175, far: 200 },
          components: { roti: 6, sabji: 1, dal: 1, rice: 0, raitaFrequency: "daily", saladFrequency: "none", sweetDishFrequency: "none", saturdaySpecial: false },
          allowedDeliveryDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
        },
      })["weekday-optimise"];

      const fullQuote = MenuModel.quoteCustomPlan({ basePlan: "weekday-optimise" }, cfg, "Vancouver");
      expect(fullQuote.customizedSubtotal).toBe(175);
      expect(fullQuote.deliveryDays).toEqual(["monday", "tuesday", "wednesday", "thursday", "friday"]);
      expect(fullQuote.deliveryDayFactor).toBe(1);

      const partialQuote = MenuModel.quoteCustomPlan(
        { basePlan: "weekday-optimise", deliveryDays: ["monday", "wednesday", "friday"] },
        cfg,
        "Abbotsford"
      );
      // 3 of 5 days at $200 far-zone price = $120
      expect(partialQuote.customizedSubtotal).toBe(120);

      expect(() =>
        MenuModel.quoteCustomPlan({ basePlan: "weekday-optimise", deliveryDays: ["monday", "saturday"] }, cfg, "Vancouver")
      ).toThrow(/does not deliver on saturday/i);
    });

    it("rejects hidden or archived plans during quote", async () => {
      const cfg = await MenuModel.getMenuConfig(true);
      cfg.plans.basic.status = "archived";
      expect(() => MenuModel.quoteCustomPlan({ basePlan: "basic" }, cfg, "Vancouver")).toThrow(/not available/i);
    });

    it("validates plan invariants", () => {
      expect(() =>
        MenuModel.validatePlan({
          key: "empty-plan",
          name: "Empty",
          kind: "fixed",
          status: "active",
          price: 100,
          components: { ...MenuModel.emptyComponents },
          allowedDeliveryDays: ["monday"],
          menuTemplate: "standard",
        })
      ).toThrow(/at least one item/i);
    });
  });

  describe("PlanController CRUD", () => {
    it("creates a new plan, prevents duplicates and reserved keys, and updates it", async () => {
      const createRes = makeRes();
      await PlanController.createPlan(
        {
          body: {
            name: "Median Plan",
            price: 170,
            prices: { local: 170, far: 195 },
            badge: "Best Value",
            components: { roti: 6, sabji: 2, dal: 0, rice: 1, raitaFrequency: "daily", saladFrequency: "threePerWeek", sweetDishFrequency: "none", saturdaySpecial: false },
            allowedDeliveryDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
            menuTemplate: "standard",
          },
        },
        createRes
      );
      expect(createRes.statusCode).toBe(201);
      expect(createRes.body.data.plan).toMatchObject({
        key: "median-plan",
        name: "Median Plan",
        price: 170,
        prices: { local: 170, far: 195 },
        allowedDeliveryDays: ["monday", "tuesday", "wednesday", "thursday", "friday"],
      });

      // Duplicate key -> 409
      const dupRes = makeRes();
      await PlanController.createPlan({ body: { name: "Median Plan", price: 170, components: { roti: 4, sabji: 1 } } }, dupRes);
      expect(dupRes.statusCode).toBe(409);

      // Reserved key -> 400
      const resvRes = makeRes();
      await PlanController.createPlan({ body: { name: "Scratch", price: 100, components: { roti: 4 } } }, resvRes);
      expect(resvRes.statusCode).toBe(400);

      // Update price and components
      const updRes = makeRes();
      await PlanController.updatePlan(
        { params: { key: "median-plan" }, body: { price: 175, components: { roti: 8, sabji: 2, dal: 1, rice: 0, raitaFrequency: "daily", saladFrequency: "none", sweetDishFrequency: "none", saturdaySpecial: false } } },
        updRes
      );
      expect(updRes.statusCode).toBe(200);
      expect(updRes.body.data.plan.price).toBe(175);
      expect(updRes.body.data.plan.components.roti).toBe(8);
    });

    it("blocks hard delete when active/pending subscriptions use the plan and succeeds when unused", async () => {
      mockSubDocs.push({ subscriptionId: "sub-1", plan: "Basic", planKey: "basic", status: "Active" });

      const blockedRes = makeRes();
      await PlanController.deletePlan({ params: { key: "basic" } }, blockedRes);
      expect(blockedRes.statusCode).toBe(409);

      // Archiving still succeeds
      const archRes = makeRes();
      await PlanController.setPlanStatus({ params: { key: "basic" }, body: { status: "archived" } }, archRes);
      expect(archRes.statusCode).toBe(200);
      expect(archRes.body.data.plan.status).toBe("archived");

      // Unused plan deletes cleanly
      mockSubDocs.length = 0;
      const delRes = makeRes();
      await PlanController.deletePlan({ params: { key: "basic" } }, delRes);
      expect(delRes.statusCode).toBe(200);

      const cfg = await MenuModel.getMenuConfig(true);
      expect(cfg.plans.basic).toBeUndefined();
    });

    it("updates special offerings (Roti-Only scratch & One-Time Meal) visibility and name", async () => {
      const res = makeRes();
      await PlanController.updateSpecialOffering(
        { params: { offering: "oneTime" }, body: { name: "Single Tiffin Trial", status: "hidden" } },
        res
      );
      expect(res.statusCode).toBe(200);
      expect(res.body.data.offering).toEqual({ name: "Single Tiffin Trial", status: "hidden" });
    });
  });

  describe("Dynamic Delivery Zones CRUD & Pricing", () => {
    it("creates a 3rd delivery zone, syncs per-plan prices, and resolves addresses & quotes for it", async () => {
      const createRes = makeRes();
      await PlanController.createZone(
        {
          body: {
            name: "Tri-Cities",
            cities: ["Coquitlam", "Port Moody", "Port Coquitlam"],
            deliveryFeeSettings: { minAmountForFreeDelivery: 180, deliveryFeePerSelectedDay: 5 },
            planPrices: { basic: 165, standard: 205, premium: 235, customizableBase: 110 },
          },
        },
        createRes
      );
      expect(createRes.statusCode).toBe(201);
      expect(createRes.body.data.zone).toMatchObject({
        key: "tri-cities",
        name: "Tri-Cities",
        cities: ["Coquitlam", "Port Moody", "Port Coquitlam"],
      });

      const cfg = await MenuModel.getMenuConfig(true);
      expect(MenuModel.getCityCategory("Port Moody", cfg)).toBe("tri-cities");
      expect(MenuModel.resolvePlanPrice(cfg, "standard", "tri-cities")).toBe(205);
      expect(cfg.plans.standard.prices["tri-cities"]).toBe(205);

      const quote = MenuModel.quoteCustomPlan({ basePlan: "standard" }, cfg, "Coquitlam");
      expect(quote.customizedSubtotal).toBe(205);

      const addrCheck = await MenuModel.validateDeliveryAddress("1200 Pinetree Way, Coquitlam, BC", "Port Moody", cfg);
      expect(addrCheck.valid).toBe(true);
      expect(addrCheck.categoryKey).toBe("tri-cities");
    });

    it("rejects assigning a city that already belongs to another zone", async () => {
      const res = makeRes();
      await PlanController.createZone(
        {
          body: {
            name: "Downtown",
            cities: ["Vancouver"],
            deliveryFeeSettings: { minAmountForFreeDelivery: 150, deliveryFeePerSelectedDay: 4 },
            planPrices: { standard: 200 },
          },
        },
        res
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.message).toMatch(/already assigned to zone/i);
    });

    it("updates zone prices, deletes unused zone, and blocks deleting the last remaining zone", async () => {
      const updRes = makeRes();
      await PlanController.updateZone(
        {
          params: { key: "far" },
          body: { name: "Fraser Valley", cities: ["Abbotsford", "Chilliwack"], planPrices: { standard: 245 } },
        },
        updRes
      );
      expect(updRes.statusCode).toBe(200);
      expect(updRes.body.data.zone.name).toBe("Fraser Valley");

      let cfg = await MenuModel.getMenuConfig(true);
      expect(cfg.plans.standard.prices.far).toBe(245);

      const delRes = makeRes();
      await PlanController.deleteZone({ params: { key: "far" } }, delRes);
      expect(delRes.statusCode).toBe(200);

      cfg = await MenuModel.getMenuConfig(true);
      expect(cfg.cityCategories.far).toBeUndefined();
      expect(cfg.plans.standard.prices.far).toBeUndefined();

      // Deleting the last remaining zone ("local") must fail with 400
      const lastRes = makeRes();
      await PlanController.deleteZone({ params: { key: "local" } }, lastRes);
      expect(lastRes.statusCode).toBe(400);
      expect(lastRes.body.message).toMatch(/at least one delivery zone/i);
    });
  });
});

