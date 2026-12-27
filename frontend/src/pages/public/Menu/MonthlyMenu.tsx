import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { ENV } from '../../../config/env.config';
import { useCity } from '../../../context/CityContext';
import WeeklyMenuView from '../../../components/menu/WeeklyMenuView';

interface PublicPlanItem {
  key: string;
  name: string;
  price: number;
  badge?: string;
  sortOrder?: number;
  kind?: string;
  components?: {
    saturdaySpecial?: boolean;
  };
}

const BUTTON_THEMES = [
  { active: 'bg-emerald-600 text-white shadow-lg scale-105', idle: 'bg-emerald-50 text-emerald-700 border-2 border-emerald-200 hover:bg-emerald-100' },
  { active: 'bg-blue-600 text-white shadow-lg scale-105', idle: 'bg-blue-50 text-blue-700 border-2 border-blue-200 hover:bg-blue-100' },
  { active: 'bg-primary text-white shadow-lg scale-105', idle: 'bg-primary/5 text-primary border-2 border-primary/20 hover:bg-primary/10' },
  { active: 'bg-purple-600 text-white shadow-lg scale-105', idle: 'bg-purple-50 text-purple-700 border-2 border-purple-200 hover:bg-purple-100' },
  { active: 'bg-amber-600 text-white shadow-lg scale-105', idle: 'bg-amber-50 text-amber-700 border-2 border-amber-200 hover:bg-amber-100' },
];

const MonthlyMenu: React.FC = () => {
  const { selectedCity } = useCity();
  const [plans, setPlans] = useState<PublicPlanItem[]>([
    { key: 'mini', name: 'Mini Pack', price: 150, sortOrder: 10 },
    { key: 'basic', name: 'Basic Pack', price: 190, sortOrder: 20 },
    { key: 'standard', name: 'Standard Pack', price: 200, badge: 'Recommended', sortOrder: 30 },
    { key: 'premium', name: 'Premium Pack', price: 240, badge: 'Popular', sortOrder: 40 },
    { key: 'family', name: 'Family Pack', price: 360, sortOrder: 50 },
  ]);
  const [selectedPlan, setSelectedPlan] = useState<string>('standard');

  useEffect(() => {
    axios
      .get(`${ENV.API_URL}/menu/plans`, { params: { city: selectedCity } })
      .then((res) => {
        const raw = res.data?.data?.plans || {};
        const list: PublicPlanItem[] = Object.entries(raw)
          .filter(([key, p]: [string, any]) => key !== 'customizable' && p.kind !== 'builder')
          .map(([key, p]: [string, any]) => ({
            key,
            name: p.name || key,
            price: p.price,
            badge: p.badge,
            sortOrder: p.sortOrder ?? 500,
            kind: p.kind,
            components: p.components,
          }))
          .sort((a, b) => (a.sortOrder ?? 500) - (b.sortOrder ?? 500));
        if (list.length > 0) {
          setPlans(list);
          setSelectedPlan((prev) => (list.some((p) => p.key === prev) ? prev : list[0].key));
        }
      })
      .catch(() => {});
  }, [selectedCity]);

  const activePlanObj = plans.find((p) => p.key === selectedPlan);

  return (
    <div className="py-8 space-y-8">
      {/* Plan Selector */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        <h3 className="text-xl font-bold text-text-primary mb-4 text-center">
          Select a plan to view the weekly menu
        </h3>
        <div className="flex flex-wrap justify-center gap-3">
          {plans.map((plan, idx) => {
            const theme = BUTTON_THEMES[idx % BUTTON_THEMES.length];
            const isSelected = selectedPlan === plan.key;
            return (
              <button
                key={plan.key}
                onClick={() => setSelectedPlan(plan.key)}
                className={`px-6 py-3.5 rounded-xl font-bold text-sm transition-all ${
                  isSelected ? theme.active : theme.idle
                }`}
              >
                {plan.name} - ${plan.price}
                {plan.badge && (
                  <span className="ml-2 text-[10px] bg-white/20 px-2 py-0.5 rounded uppercase">
                    {plan.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Weekly Menu */}
      <WeeklyMenuView
        planType={selectedPlan}
        planName={activePlanObj?.name}
        planPrice={activePlanObj?.price}
        hasSaturdaySpecial={Boolean(activePlanObj?.components?.saturdaySpecial ?? selectedPlan === 'premium')}
      />

      {/* Important Note */}
      <div className="bg-orange-50 border-l-4 border-orange-500 p-6 rounded-lg">
        <p className="text-orange-800 font-medium">
          <strong>Note:</strong> No Sabzi repeated for 20 days. All meals are prepared using 100% fresh ingredients — nothing frozen.
        </p>
      </div>
    </div>
  );
};

export default MonthlyMenu;
