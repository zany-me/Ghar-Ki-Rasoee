import React, { useState, useEffect } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { ENV } from '../../../config/env.config';
import { useCity } from '../../../context/CityContext';

interface Plan {
  key: string;
  name: string;
  description?: string;
  price: number;
  features: string[];
  popular?: boolean;
  badge?: string;
  sortOrder?: number;
  kind?: 'fixed' | 'builder';
  roti?: number;
  sabziChoices?: number;
  allowedDeliveryDays?: string[];
  components?: Record<string, any>;
}

const staticFallbackPlans: Plan[] = [
  {
    key: 'mini',
    name: 'Mini Pack',
    price: 150,
    features: ['4 Tawa Roti', '1 Sabzi (Choose from daily options)', 'No Sabzi Repeated for 20 Days', '6 Days delivery (Mon - Sat, Sunday Off)'],
    popular: false,
    badge: '',
    sortOrder: 10
  },
  {
    key: 'basic',
    name: 'Basic Pack',
    price: 190,
    features: ['6 Tawa Roti', '2 Sabzi (Choose from daily options)', 'No Sabzi Repeated for 20 Days', '6 Days delivery (Mon - Sat, Sunday Off)'],
    popular: false,
    badge: '',
    sortOrder: 20
  },
  {
    key: 'standard',
    name: 'Standard Pack',
    price: 200,
    features: ['8 Tawa Roti', '2 Sabzi (Choose from daily options)', 'No Sabzi Repeated for 20 Days', '6 Days delivery (Mon - Sat, Sunday Off)'],
    popular: false,
    badge: 'Recommended',
    sortOrder: 30
  },
  {
    key: 'premium',
    name: 'Premium Pack',
    price: 240,
    features: ['8 Tawa Roti', '2 Sabzi (Choose from daily options)', 'Daily Raita', 'Saturday Special + Sweet Dish', '6 Days delivery (Mon - Sat, Sunday Off)'],
    popular: true,
    badge: 'Most Popular',
    sortOrder: 40
  },
  {
    key: 'family',
    name: 'Family Pack',
    price: 360,
    features: ['16 Tawa Roti', '2 Dal + 2 Sabzi (Choose from daily options)', 'No Sabzi Repeated for 20 Days', 'Rice on Demand', '6 Days delivery (Mon - Sat, Sunday Off)'],
    popular: false,
    badge: 'Best for Families',
    sortOrder: 50
  },
  {
    key: 'customizable',
    name: 'Build Your Own Plan',
    price: 200,
    features: ['Fully customizable daily meal choices', 'Customize Roti, Dal & Rice quantity', 'Choose Sabzi quantity (0 to 3)', 'Configure Raita, Salad & Desserts', 'Real-time dynamic pricing'],
    popular: false,
    badge: 'Highly Flexible',
    sortOrder: 900
  }
];

const PlansSection: React.FC = () => {
  const navigate = useNavigate();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const { selectedCity, selectedCategory, cityCategories, openCityModal } = useCity();

  useEffect(() => {
    const fetchPlans = async () => {
      try {
        setLoading(true);
        const res = await axios.get(`${ENV.API_URL}/menu/plans`, {
          params: { city: selectedCity }
        });
        const plansObj = res.data.data.plans;
        const plansArray: Plan[] = Object.keys(plansObj).map(key => {
          const plan = plansObj[key];
          const isBuilder = key === 'customizable' || plan.kind === 'builder';
          const badge = plan.badge !== undefined && plan.badge !== ''
            ? plan.badge
            : (key === 'premium' ? 'Most Popular' : key === 'standard' ? 'Recommended' : isBuilder ? 'Highly Flexible' : '');
          const popular = key === 'premium' || badge.toLowerCase().includes('popular');
          return {
            key,
            name: plan.name,
            description: plan.description,
            price: plan.price,
            features: plan.features || [],
            popular,
            badge,
            sortOrder: plan.sortOrder ?? (isBuilder ? 900 : 500),
            kind: plan.kind || (isBuilder ? 'builder' : 'fixed'),
            roti: plan.components?.roti ?? plan.roti,
            sabziChoices: plan.components?.sabji ?? plan.sabziChoices,
            allowedDeliveryDays: plan.allowedDeliveryDays,
            components: plan.components,
          };
        });

        // Sort by admin-defined sortOrder, keeping Build Your Own last
        plansArray.sort((a, b) => {
          if (a.key === 'customizable' || a.kind === 'builder') return 1;
          if (b.key === 'customizable' || b.kind === 'builder') return -1;
          return (a.sortOrder ?? 500) - (b.sortOrder ?? 500);
        });

        setPlans(plansArray);
      } catch (error) {
        console.error("Failed to fetch plans from backend, using fallback:", error);
        setPlans(staticFallbackPlans);
      } finally {
        setLoading(false);
      }
    };

    fetchPlans();
  }, [selectedCity]);

  if (loading) {
    return (
      <section className="py-24 bg-white text-center">
        <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
        <p className="text-text-secondary">Loading pricing plans...</p>
      </section>
    );
  }

  return (
    <section className="py-12 sm:py-16 lg:py-20 bg-slate-50/90 relative overflow-hidden">
      {/* Decorative Blur */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[900px] h-[900px] bg-primary/5 rounded-full blur-3xl pointer-events-none"></div>

      <div className="w-full max-w-[1840px] mx-auto px-4 sm:px-6 lg:px-6 xl:px-4 relative z-10">
        <div className="text-center mb-10 sm:mb-12">
          <h2 className="text-xs sm:text-sm font-bold text-primary tracking-widest uppercase mb-2 sm:mb-3">Pricing Plans</h2>
          <h3 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-text-primary mb-4 sm:mb-6">Simple, Transparent Pricing</h3>
          <p className="text-sm sm:text-base lg:text-lg text-text-secondary max-w-2xl mx-auto leading-relaxed px-2">
            Select a plan that fits your lifestyle. Pause or cancel anytime. No hidden fees, just great food delivered to you.
          </p>
          {selectedCity && (
            <div className="mt-4 inline-flex flex-wrap items-center justify-center gap-2 bg-white border border-slate-200 px-4 py-1.5 rounded-full text-xs font-semibold text-gray-700 shadow-sm">
              <span>Showing plans for: <strong className="text-text-primary">{selectedCity}</strong></span>
              {selectedCategory && cityCategories[selectedCategory] && (
                <span className="bg-red-100 text-primary text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {cityCategories[selectedCategory].name || selectedCategory}
                </span>
              )}
              <button 
                onClick={openCityModal}
                className="text-primary hover:underline font-bold ml-1"
              >
                Change
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-flow-col xl:auto-cols-fr gap-6 sm:gap-5 xl:gap-3 2xl:gap-4 pt-4 items-stretch">
          {plans.map((plan) => {
            const isCustom = plan.key === 'customizable';
            const isStandard = plan.key === 'standard';
            const isFamily = plan.key === 'family';
            return (
              <div 
                key={plan.key}
                className={`relative rounded-3xl p-6 sm:p-5 xl:p-4 2xl:p-6 transition-all duration-300 flex flex-col justify-between border-2 hover:-translate-y-1.5 min-w-0
                  ${plan.popular 
                    ? 'border-primary bg-gradient-to-b from-red-50/50 via-white to-white shadow-[0_14px_36px_-10px_rgba(200,30,30,0.25)] z-10 ring-2 ring-primary/15' 
                    : isCustom
                    ? 'border-amber-400 bg-gradient-to-b from-amber-50/60 via-white to-white shadow-[0_14px_36px_-10px_rgba(245,158,11,0.24)] z-10 ring-2 ring-amber-400/20'
                    : isStandard
                    ? 'border-blue-300 bg-gradient-to-b from-blue-50/45 via-white to-white shadow-[0_12px_30px_-10px_rgba(37,99,235,0.18)] hover:border-blue-500 hover:shadow-[0_18px_36px_-10px_rgba(37,99,235,0.25)]'
                    : isFamily
                    ? 'border-emerald-400 bg-gradient-to-b from-emerald-50/45 via-white to-white shadow-[0_12px_30px_-10px_rgba(16,185,129,0.18)] hover:border-emerald-500 hover:shadow-[0_18px_36px_-10px_rgba(16,185,129,0.25)]'
                    : 'border-slate-300/90 bg-white shadow-[0_10px_28px_-10px_rgba(15,23,42,0.14),0_2px_6px_rgba(15,23,42,0.05)] hover:border-emerald-500 hover:shadow-[0_16px_34px_-10px_rgba(15,23,42,0.18)]'
                  }
                `}
              >
                {/* Custom/Popular Badge */}
                {plan.badge && (
                  <div className={`absolute -top-3.5 left-1/2 transform -translate-x-1/2 px-3 py-1 rounded-full text-[10px] xl:text-[9px] 2xl:text-[10px] font-black uppercase tracking-wider shadow-md whitespace-nowrap z-20
                    ${plan.popular 
                      ? 'bg-gradient-to-r from-primary to-primary-hover text-white shadow-red-200' 
                      : isCustom 
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-amber-200' 
                      : isStandard
                      ? 'bg-blue-600 text-white shadow-blue-200'
                      : 'bg-emerald-600 text-white shadow-emerald-200'}`}>
                    {plan.badge}
                  </div>
                )}
                
                <div>
                  <div className="text-center mb-4 mt-3">
                    <h4 className={`text-xl sm:text-lg xl:text-base 2xl:text-xl font-black mb-1 flex items-center justify-center gap-1 leading-tight ${
                      plan.popular ? 'text-primary' : isCustom ? 'text-amber-600' : isStandard ? 'text-blue-700' : isFamily ? 'text-emerald-700' : 'text-slate-900'
                    }`}>
                      {isCustom && <Sparkles size={16} className="text-amber-500 shrink-0" />}
                      <span>{plan.name}</span>
                    </h4>
                    {plan.description && (
                      <p className="text-xs xl:text-[11px] 2xl:text-xs text-slate-500 mb-3 px-1 line-clamp-2 leading-snug">{plan.description}</p>
                    )}
                    {isCustom ? (
                      <div className="h-[48px] flex items-center justify-center">
                        <span className="text-xs xl:text-[11px] 2xl:text-xs font-extrabold uppercase text-amber-700 tracking-wider bg-amber-100/80 border-2 border-amber-400 px-3.5 py-1.5 rounded-full shadow-xs whitespace-nowrap">
                          Flexible Price
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-end justify-center gap-0.5">
                        <span className="text-lg xl:text-base 2xl:text-lg font-bold text-slate-500 mb-1">$</span>
                        <span className={`text-4xl xl:text-3xl 2xl:text-[2.75rem] font-black tracking-tight leading-none ${
                          plan.popular ? 'text-primary' : isStandard ? 'text-blue-600' : isFamily ? 'text-emerald-600' : 'text-slate-900'
                        }`}>
                          {plan.price}
                        </span>
                        <span className="text-xs text-slate-500 font-semibold mb-1">/mo</span>
                      </div>
                    )}
                  </div>

                  <div className="w-full h-px bg-gradient-to-r from-transparent via-slate-200 to-transparent mb-4"></div>

                  <ul className="space-y-2.5 mb-6">
                    {plan.features.map((feature, idx) => (
                      <li key={idx} className="flex items-start text-sm sm:text-xs 2xl:text-[13px] text-slate-700 font-medium">
                        <div className={`mt-0.5 mr-2 shrink-0 rounded-full p-0.5 
                          ${plan.popular 
                            ? 'bg-red-100 text-primary' 
                            : isCustom 
                            ? 'bg-amber-100 text-amber-600' 
                            : isStandard
                            ? 'bg-blue-100 text-blue-600'
                            : 'bg-emerald-100 text-emerald-600'}`}>
                          <Check size={10} strokeWidth={3} />
                        </div>
                        <span className="leading-snug">{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button 
                  onClick={() => {
                    if (isCustom) {
                      navigate('/subscription/customize-plan');
                    } else {
                      navigate('/subscription-checkout', { state: { plan } });
                    }
                  }}
                  className={`w-full py-3 xl:py-2.5 px-3 rounded-xl font-black text-xs tracking-wide uppercase transition-all duration-200 shadow-sm flex justify-center items-center gap-1.5 mt-auto
                    ${plan.popular 
                      ? 'bg-gradient-to-r from-primary to-primary-hover text-white hover:shadow-lg hover:shadow-primary/30 hover:brightness-110' 
                      : isCustom
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white hover:shadow-lg hover:shadow-amber-500/30 hover:brightness-110'
                      : isStandard
                      ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-blue-200'
                      : isFamily
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-200'
                      : 'bg-emerald-50 text-emerald-700 border-2 border-emerald-500 hover:bg-emerald-600 hover:text-white'
                    }
                  `}
                >
                  {isCustom ? 'Configure Plan' : `Choose ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default PlansSection;
