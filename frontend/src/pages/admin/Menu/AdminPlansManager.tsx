import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { ENV } from '../../../config/env.config';
import { useAuth } from '../../../context/AuthContext';
import { toast } from 'sonner';
import {
  Plus,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  Archive,
  Copy,
  Check,
  X,
  RefreshCw,
  Users,
  Sparkles,
  Calendar,
  AlertCircle,
  Sliders,
} from 'lucide-react';
import NumberInput from '../../../components/common/NumberInput';

export interface PlanComponents {
  roti: number;
  sabji: number;
  dal: number;
  rice: number;
  raitaFrequency: 'none' | 'threePerWeek' | 'daily';
  saladFrequency: 'none' | 'threePerWeek' | 'daily';
  sweetDishFrequency: 'none' | 'twicePerWeek' | 'daily';
  saturdaySpecial: boolean;
}

export interface AdminPlan {
  key: string;
  name: string;
  description?: string;
  badge?: string;
  sortOrder: number;
  status: 'active' | 'hidden' | 'archived';
  kind: 'fixed' | 'builder';
  price: number;
  prices?: Record<string, number>;
  components?: PlanComponents;
  allowedDeliveryDays?: string[];
  menuTemplate?: 'basic' | 'standard' | 'premium';
  allowCustomize?: boolean;
  features?: string[];
  subscriberCount?: number;
}

interface SpecialOffering {
  name: string;
  status: 'active' | 'hidden';
}

interface ZoneInfo {
  key: string;
  name: string;
}

interface Props {
  onPlansChanged?: () => void;
}

const ALL_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const DAY_LABELS: Record<string, string> = {
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
};

const FREQ_LABELS: Record<string, string> = {
  none: 'None',
  threePerWeek: '3x / week (M/W/F)',
  twicePerWeek: '2x / week (Wed/Sat)',
  daily: 'Daily',
};

const EMPTY_COMPONENTS: PlanComponents = {
  roti: 6,
  sabji: 2,
  dal: 0,
  rice: 0,
  raitaFrequency: 'threePerWeek',
  saladFrequency: 'none',
  sweetDishFrequency: 'none',
  saturdaySpecial: false,
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function generatePreviewFeatures(plan: Partial<AdminPlan>): string[] {
  if (plan.features && plan.features.filter(Boolean).length > 0) {
    return plan.features.filter(Boolean);
  }
  const c = plan.components || EMPTY_COMPONENTS;
  const freq: Record<string, string> = {
    threePerWeek: '3 times a week',
    twicePerWeek: '2 times a week',
    daily: 'daily',
  };
  const out: string[] = [];
  if (c.roti > 0) out.push(`${c.roti} Tawa Roti`);
  if (c.sabji > 0) out.push(`${c.sabji} Sabzi (Choose from daily options)`);
  if (c.dal > 0) out.push(`${c.dal} Dal`);
  if (c.rice > 0) out.push(`${c.rice} Rice`);
  if (c.raitaFrequency && c.raitaFrequency !== 'none') out.push(`Raita ${freq[c.raitaFrequency]}`);
  if (c.saladFrequency && c.saladFrequency !== 'none') out.push(`Salad ${freq[c.saladFrequency]}`);
  if (c.sweetDishFrequency && c.sweetDishFrequency !== 'none') out.push(`Sweet dish ${freq[c.sweetDishFrequency]}`);
  if (c.saturdaySpecial) out.push('Saturday Special Food');
  const days = plan.allowedDeliveryDays || [...ALL_DAYS];
  out.push(
    days.length === 6
      ? '6 Days delivery (Mon - Sat)'
      : `${days.length} Days delivery (${days.map((d) => DAY_LABELS[d] || d).join(', ')})`
  );
  return out;
}

const AdminPlansManager: React.FC<Props> = ({ onPlansChanged }) => {
  const { user } = useAuth();
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [specialOfferings, setSpecialOfferings] = useState<Record<string, SpecialOffering>>({});
  const [zones, setZones] = useState<ZoneInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [form, setForm] = useState<AdminPlan>({
    key: '',
    name: '',
    description: '',
    badge: '',
    sortOrder: 40,
    status: 'active',
    kind: 'fixed',
    price: 180,
    prices: {},
    components: { ...EMPTY_COMPONENTS },
    allowedDeliveryDays: [...ALL_DAYS],
    menuTemplate: 'standard',
    allowCustomize: true,
    features: [],
  });
  const [manualKey, setManualKey] = useState(false);

  const fetchPlans = useCallback(async () => {
    try {
      setLoading(true);
      const token = await user?.getIdToken();
      const res = await axios.get(`${ENV.API_URL}/admin/plans`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data.success) {
        setPlans(res.data.data.plans || []);
        setSpecialOfferings(res.data.data.specialOfferings || {});
        setZones(res.data.data.zones || []);
      }
    } catch (err) {
      console.error('Failed to load plans:', err);
      toast.error('Failed to load subscription plans');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) fetchPlans();
  }, [user, fetchPlans]);

  const openCreateModal = (duplicateFrom?: AdminPlan) => {
    setEditingKey(null);
    setManualKey(false);
    const maxOrder = Math.max(0, ...plans.filter((p) => p.kind === 'fixed').map((p) => p.sortOrder || 0));
    if (duplicateFrom) {
      setForm({
        ...duplicateFrom,
        key: slugify(`${duplicateFrom.name} copy`),
        name: `${duplicateFrom.name} Copy`,
        status: 'active',
        kind: 'fixed',
        sortOrder: maxOrder + 10,
        prices: { ...(duplicateFrom.prices || {}) },
        components: { ...EMPTY_COMPONENTS, ...(duplicateFrom.components || {}) },
        allowedDeliveryDays: [...(duplicateFrom.allowedDeliveryDays || ALL_DAYS)],
        features: [...(duplicateFrom.features || [])],
      });
    } else {
      const zonePrices: Record<string, number> = {};
      zones.forEach((z) => {
        zonePrices[z.key] = z.key === 'far' ? 210 : 180;
      });
      setForm({
        key: '',
        name: '',
        description: '',
        badge: '',
        sortOrder: maxOrder + 10,
        status: 'active',
        kind: 'fixed',
        price: 180,
        prices: zonePrices,
        components: { ...EMPTY_COMPONENTS },
        allowedDeliveryDays: [...ALL_DAYS],
        menuTemplate: 'standard',
        allowCustomize: true,
        features: [],
      });
    }
    setModalOpen(true);
  };

  const openEditModal = (plan: AdminPlan) => {
    setEditingKey(plan.key);
    setManualKey(true);
    setForm({
      ...plan,
      description: plan.description || '',
      badge: plan.badge || '',
      prices: { ...(plan.prices || {}) },
      components: plan.kind === 'fixed' ? { ...EMPTY_COMPONENTS, ...(plan.components || {}) } : undefined,
      allowedDeliveryDays: plan.kind === 'fixed' ? [...(plan.allowedDeliveryDays || ALL_DAYS)] : undefined,
      menuTemplate: plan.menuTemplate || 'standard',
      allowCustomize: plan.allowCustomize !== false,
      features: [...(plan.features || [])],
    });
    setModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Plan name is required');
      return;
    }
    try {
      setSaving(true);
      const token = await user?.getIdToken();
      const payload = {
        ...form,
        features: (form.features || []).map((f) => f.trim()).filter(Boolean),
      };
      if (editingKey) {
        await axios.put(`${ENV.API_URL}/admin/plans/${editingKey}`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        toast.success(`Updated "${form.name}"`);
      } else {
        await axios.post(`${ENV.API_URL}/admin/plans`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        toast.success(`Created "${form.name}"`);
      }
      setModalOpen(false);
      await fetchPlans();
      onPlansChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save plan');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (plan: AdminPlan, status: 'active' | 'hidden' | 'archived') => {
    try {
      const token = await user?.getIdToken();
      await axios.patch(
        `${ENV.API_URL}/admin/plans/${plan.key}/status`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(`${plan.name} marked as ${status}`);
      await fetchPlans();
      onPlansChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update status');
    }
  };

  const handleDeletePlan = async (plan: AdminPlan) => {
    if ((plan.subscriberCount || 0) > 0) {
      toast.error(`${plan.name} has ${plan.subscriberCount} active/pending subscriber(s). Hide or archive it instead.`);
      return;
    }
    if (!window.confirm(`Permanently delete "${plan.name}"? This cannot be undone.`)) return;
    try {
      const token = await user?.getIdToken();
      await axios.delete(`${ENV.API_URL}/admin/plans/${plan.key}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success(`Deleted "${plan.name}"`);
      await fetchPlans();
      onPlansChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete plan');
    }
  };

  const handleUpdateSpecial = async (key: string, updates: Partial<SpecialOffering>) => {
    try {
      const token = await user?.getIdToken();
      await axios.put(`${ENV.API_URL}/admin/plans/special/${key}`, updates, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success('Special offering updated');
      await fetchPlans();
      onPlansChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update offering');
    }
  };

  const toggleDay = (day: string) => {
    const current = form.allowedDeliveryDays || [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    if (next.length === 0) {
      toast.error('At least one delivery day is required');
      return;
    }
    setForm({ ...form, allowedDeliveryDays: ALL_DAYS.filter((d) => next.includes(d)) });
  };

  const updateComp = <K extends keyof PlanComponents>(field: K, value: PlanComponents[K]) => {
    setForm({
      ...form,
      components: { ...(form.components || EMPTY_COMPONENTS), [field]: value },
    });
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-stone-200/60 p-12 text-center">
        <div className="w-8 h-8 border-2 border-purple-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-stone-500 mt-3 font-medium">Loading dynamic plan catalog...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header + Create CTA */}
      <section className="bg-white rounded-3xl border border-stone-200/60 p-6 sm:p-8 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-5">
          <div>
            <span className="text-[10px] font-extrabold tracking-widest text-purple-800 bg-purple-100 border border-purple-200 px-2.5 py-0.5 rounded-md uppercase">
              Dynamic Plan Catalog
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-stone-900 mt-1">
              Subscription Plans &amp; Custom Plan Builder
            </h2>
            <p className="text-stone-500 text-xs mt-1">
              Add new plans, customize ingredients, set city-zone prices, or hide/archive plans anytime. Connected directly to Stripe &amp; COD checkout.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchPlans}
              className="px-3.5 py-2 text-xs font-semibold text-stone-600 bg-stone-50 border border-stone-200 rounded-xl hover:bg-stone-100 transition flex items-center gap-1.5"
            >
              <RefreshCw size={13} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="px-4 py-2 text-xs font-bold text-white bg-purple-700 hover:bg-purple-800 rounded-xl shadow-sm transition flex items-center gap-1.5"
            >
              <Plus size={14} />
              Create New Plan
            </button>
          </div>
        </div>

        {/* Plans Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {plans.map((plan) => {
            const isBuilder = plan.kind === 'builder';
            const statusStyle =
              plan.status === 'active'
                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                : plan.status === 'hidden'
                ? 'bg-amber-100 text-amber-800 border-amber-200'
                : 'bg-stone-200 text-stone-700 border-stone-300';
            const c = plan.components;
            const hasSubs = (plan.subscriberCount || 0) > 0;

            return (
              <div
                key={plan.key}
                className={`rounded-2xl border p-5 flex flex-col justify-between transition ${
                  plan.status === 'active'
                    ? 'bg-white border-stone-200/90 hover:border-purple-300 hover:shadow-md'
                    : 'bg-stone-50/80 border-stone-200/60 opacity-85'
                }`}
              >
                <div className="space-y-4">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-base font-bold text-stone-900">{plan.name}</h3>
                        {plan.badge && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                            {plan.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono text-stone-400 mt-0.5">
                        key: {plan.key} · order #{plan.sortOrder}
                      </p>
                    </div>
                    <span className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md border ${statusStyle}`}>
                      {plan.status}
                    </span>
                  </div>

                  {/* Prices */}
                  <div className="flex flex-wrap items-center gap-2 bg-stone-50 rounded-xl p-3 border border-stone-100">
                    <div>
                      <span className="text-[10px] font-bold text-stone-400 uppercase block">Default</span>
                      <span className="text-lg font-black text-stone-900">${plan.price}</span>
                      <span className="text-[10px] text-stone-500">/mo</span>
                    </div>
                    {zones.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 ml-auto">
                        {zones.map((z) => {
                          const zp = plan.prices?.[z.key];
                          if (zp === undefined) return null;
                          return (
                            <span
                              key={z.key}
                              className="text-[11px] font-semibold bg-white border border-stone-200 px-2 py-1 rounded-lg text-stone-700"
                            >
                              {z.name.split(' ')[0]}: <strong>${zp}</strong>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Components Breakdown */}
                  {!isBuilder && c ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="text-[11px] font-bold bg-amber-50 text-amber-900 border border-amber-200/70 px-2 py-0.5 rounded-md">
                          🫓 {c.roti} Roti
                        </span>
                        <span className="text-[11px] font-bold bg-blue-50 text-blue-900 border border-blue-200/70 px-2 py-0.5 rounded-md">
                          🍲 {c.sabji} Sabji
                        </span>
                        {c.dal > 0 && (
                          <span className="text-[11px] font-bold bg-yellow-50 text-yellow-900 border border-yellow-200/70 px-2 py-0.5 rounded-md">
                            🥣 {c.dal} Dal
                          </span>
                        )}
                        {c.rice > 0 && (
                          <span className="text-[11px] font-bold bg-stone-100 text-stone-800 border border-stone-200 px-2 py-0.5 rounded-md">
                            🍚 {c.rice} Rice
                          </span>
                        )}
                        {c.raitaFrequency !== 'none' && (
                          <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/70 px-2 py-0.5 rounded-md">
                            Raita: {c.raitaFrequency === 'daily' ? 'Daily' : '3x/wk'}
                          </span>
                        )}
                        {c.saladFrequency !== 'none' && (
                          <span className="text-[11px] font-semibold bg-green-50 text-green-800 border border-green-200/70 px-2 py-0.5 rounded-md">
                            Salad: {c.saladFrequency === 'daily' ? 'Daily' : '3x/wk'}
                          </span>
                        )}
                        {c.sweetDishFrequency !== 'none' && (
                          <span className="text-[11px] font-semibold bg-pink-50 text-pink-800 border border-pink-200/70 px-2 py-0.5 rounded-md">
                            Sweet: {c.sweetDishFrequency === 'daily' ? 'Daily' : '2x/wk'}
                          </span>
                        )}
                        {c.saturdaySpecial && (
                          <span className="text-[11px] font-semibold bg-purple-50 text-purple-800 border border-purple-200/70 px-2 py-0.5 rounded-md">
                            ⭐ Sat Special
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-stone-500 pt-1">
                        <span className="flex items-center gap-1">
                          <Calendar size={12} className="text-stone-400" />
                          {(plan.allowedDeliveryDays || ALL_DAYS).map((d) => DAY_LABELS[d]).join(', ')}
                        </span>
                        <span className="capitalize bg-stone-100 px-2 py-0.5 rounded text-[10px] font-semibold text-stone-600">
                          Menu: {plan.menuTemplate || 'standard'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-stone-600 bg-amber-50/70 border border-amber-200/60 rounded-xl p-3 flex items-start gap-2">
                      <Sliders size={14} className="text-amber-700 mt-0.5 shrink-0" />
                      <span>Dynamic Build-Your-Own card. Rates are configured in Pricing &amp; Add-ons.</span>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="pt-4 mt-4 border-t border-stone-100 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-600">
                    <Users size={12} className="text-stone-400" />
                    {plan.subscriberCount || 0} active
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(plan)}
                      title="Edit plan"
                      className="p-1.5 text-stone-600 hover:text-purple-700 hover:bg-purple-50 rounded-lg transition"
                    >
                      <Edit3 size={14} />
                    </button>
                    {!isBuilder && (
                      <button
                        type="button"
                        onClick={() => openCreateModal(plan)}
                        title="Duplicate plan"
                        className="p-1.5 text-stone-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition"
                      >
                        <Copy size={14} />
                      </button>
                    )}
                    {plan.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(plan, 'hidden')}
                        title="Hide from storefront"
                        className="p-1.5 text-stone-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition"
                      >
                        <EyeOff size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(plan, 'active')}
                        title="Publish to storefront"
                        className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg transition"
                      >
                        <Eye size={14} />
                      </button>
                    )}
                    {plan.status !== 'archived' && !isBuilder && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(plan, 'archived')}
                        title="Archive plan"
                        className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition"
                      >
                        <Archive size={14} />
                      </button>
                    )}
                    {!isBuilder && (
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(plan)}
                        disabled={hasSubs}
                        title={hasSubs ? `Cannot delete: ${plan.subscriberCount} active/pending subscribers` : 'Delete plan permanently'}
                        className={`p-1.5 rounded-lg transition ${
                          hasSubs
                            ? 'text-stone-300 cursor-not-allowed'
                            : 'text-stone-500 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Special Formula Offerings (Roti-Only Scratch & One-Time Meal) */}
      <section className="bg-white rounded-3xl border border-stone-200/60 p-6 sm:p-8 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] space-y-5">
        <div className="border-b border-stone-100 pb-4">
          <span className="text-[10px] font-extrabold tracking-widest text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-0.5 rounded-md uppercase">
            Formula-Priced Offerings
          </span>
          <h3 className="text-base sm:text-lg font-bold text-stone-900 mt-1">
            Roti-Only (Build from Scratch) &amp; One-Time Meal Visibility
          </h3>
          <p className="text-stone-500 text-xs mt-0.5">
            Rename or show/hide these formula-priced options. Their per-item pricing formulas remain in the Pricing &amp; Add-ons tab.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(specialOfferings).map(([key, offering]) => (
            <div
              key={key}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-stone-200/80 bg-stone-50/50"
            >
              <div className="flex-1 min-w-0">
                <span className="text-[10px] font-mono uppercase text-stone-400 block">
                  {key === 'scratch' ? 'Roti-Only / Scratch Builder' : 'One-Time Tiffin Order'}
                </span>
                <input
                  type="text"
                  defaultValue={offering.name}
                  onBlur={(e) => {
                    const val = e.target.value.trim();
                    if (val && val !== offering.name) {
                      handleUpdateSpecial(key, { name: val });
                    }
                  }}
                  className="mt-1 w-full px-3 py-1.5 text-sm font-bold text-stone-900 bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-purple-600"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  handleUpdateSpecial(key, {
                    status: offering.status === 'active' ? 'hidden' : 'active',
                  })
                }
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 shrink-0 ${
                  offering.status === 'active'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-stone-200 text-stone-700 border-stone-300 hover:bg-stone-300'
                }`}
              >
                {offering.status === 'active' ? <Eye size={13} /> : <EyeOff size={13} />}
                {offering.status === 'active' ? 'Visible' : 'Hidden'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Create / Edit Plan Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-stone-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  {editingKey ? `Edit Plan: ${form.name}` : 'Create New Subscription Plan'}
                </h3>
                <p className="text-xs text-stone-500">
                  Configure meal contents, city pricing, and delivery days. Changes sync live to storefront and Stripe checkout.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-stone-400 hover:text-stone-800 hover:bg-stone-200/60 rounded-xl transition"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePlan} className="flex-1 overflow-y-auto p-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left 2 Columns: Form Controls */}
                <div className="lg:col-span-2 space-y-6">
                  {editingKey && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-600" />
                      <span>
                        Price or ingredient updates apply to <strong>new checkouts only</strong>. Existing active and recurring Stripe subscribers keep their purchased snapshot.
                      </span>
                    </div>
                  )}

                  {/* Identity */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-stone-700 block mb-1">Plan Name *</label>
                      <input
                        type="text"
                        required
                        maxLength={60}
                        value={form.name}
                        onChange={(e) => {
                          const name = e.target.value;
                          setForm({
                            ...form,
                            name,
                            key: editingKey || manualKey ? form.key : slugify(name),
                          });
                        }}
                        placeholder="e.g. Median Plan, Optimise Plan, Roti Lovers"
                        className="w-full px-3.5 py-2 text-sm font-semibold border border-stone-200 rounded-xl focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-stone-700 block mb-1">
                        Plan Key (slug) {editingKey && <span className="text-stone-400 font-normal">(locked)</span>}
                      </label>
                      <input
                        type="text"
                        disabled={Boolean(editingKey)}
                        value={form.key}
                        onChange={(e) => {
                          setManualKey(true);
                          setForm({ ...form, key: slugify(e.target.value) });
                        }}
                        placeholder="median-plan"
                        className="w-full px-3.5 py-2 text-sm font-mono border border-stone-200 rounded-xl bg-stone-50 disabled:opacity-60 focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-stone-700 block mb-1">Badge (optional)</label>
                      <input
                        type="text"
                        maxLength={30}
                        value={form.badge || ''}
                        onChange={(e) => setForm({ ...form, badge: e.target.value })}
                        placeholder="e.g. Most Popular, Best Value"
                        className="w-full px-3.5 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-purple-600"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-stone-700 block mb-1">Display Order</label>
                      <NumberInput
                        min={0}
                        max={9999}
                        value={form.sortOrder}
                        onChange={(val) => setForm({ ...form, sortOrder: val })}
                        className="w-full px-3.5 py-2 text-sm font-semibold border border-stone-200 rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-stone-700 block mb-1">Short Description (optional)</label>
                    <input
                      type="text"
                      maxLength={300}
                      value={form.description || ''}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="Who is this plan best for?"
                      className="w-full px-3.5 py-2 text-sm border border-stone-200 rounded-xl focus:outline-none focus:border-purple-600"
                    />
                  </div>

                  {/* Pricing */}
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700">
                      Monthly Pricing (CAD)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-stone-600 block mb-1">Default Price *</label>
                        <div className="relative flex items-center">
                          <span className="absolute left-3 text-stone-400 text-xs font-bold">$</span>
                          <NumberInput
                            min={1}
                            value={form.price}
                            onChange={(val) => setForm({ ...form, price: val })}
                            className="w-full pl-7 pr-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-bold"
                          />
                        </div>
                      </div>
                      {zones.map((z) => (
                        <div key={z.key}>
                          <label className="text-[11px] font-bold text-stone-600 block mb-1">{z.name} Price</label>
                          <div className="relative flex items-center">
                            <span className="absolute left-3 text-stone-400 text-xs font-bold">$</span>
                            <NumberInput
                              min={0}
                              value={form.prices?.[z.key] ?? form.price}
                              onChange={(val) =>
                                setForm({
                                  ...form,
                                  prices: { ...(form.prices || {}), [z.key]: val },
                                })
                              }
                              className="w-full pl-7 pr-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-bold"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Fixed Plan Components */}
                  {form.kind === 'fixed' && form.components && (
                    <>
                      <div className="p-4 rounded-2xl bg-purple-50/40 border border-purple-200/60 space-y-4">
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-purple-900">
                          Daily Meal Contents
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {(['roti', 'sabji', 'dal', 'rice'] as const).map((item) => (
                            <div key={item} className="bg-white p-3 rounded-xl border border-stone-200/80">
                              <label className="text-[11px] font-bold text-stone-700 capitalize block mb-1">
                                {item === 'roti' ? '🫓 Tawa Roti' : item === 'sabji' ? '🍲 Sabji' : item === 'dal' ? '🥣 Dal' : '🍚 Rice'}
                              </label>
                              <NumberInput
                                min={0}
                                max={50}
                                value={form.components![item]}
                                onChange={(val) => updateComp(item, val)}
                                className="w-full px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold text-stone-900"
                              />
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="text-[11px] font-bold text-stone-700 block mb-1">🥣 Raita Frequency</label>
                            <select
                              value={form.components.raitaFrequency}
                              onChange={(e) => updateComp('raitaFrequency', e.target.value as any)}
                              className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold"
                            >
                              {(['none', 'threePerWeek', 'daily'] as const).map((f) => (
                                <option key={f} value={f}>{FREQ_LABELS[f]}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-stone-700 block mb-1">🥗 Salad Frequency</label>
                            <select
                              value={form.components.saladFrequency}
                              onChange={(e) => updateComp('saladFrequency', e.target.value as any)}
                              className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold"
                            >
                              {(['none', 'threePerWeek', 'daily'] as const).map((f) => (
                                <option key={f} value={f}>{FREQ_LABELS[f]}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-stone-700 block mb-1">🍮 Sweet Dish</label>
                            <select
                              value={form.components.sweetDishFrequency}
                              onChange={(e) => updateComp('sweetDishFrequency', e.target.value as any)}
                              className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-semibold"
                            >
                              {(['none', 'twicePerWeek', 'daily'] as const).map((f) => (
                                <option key={f} value={f}>{FREQ_LABELS[f]}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-6 pt-1">
                          <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.components.saturdaySpecial}
                              onChange={(e) => updateComp('saturdaySpecial', e.target.checked)}
                              className="w-4 h-4 rounded accent-purple-700"
                            />
                            ⭐ Include Saturday Special Food
                          </label>
                          <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.allowCustomize !== false}
                              onChange={(e) => setForm({ ...form, allowCustomize: e.target.checked })}
                              className="w-4 h-4 rounded accent-purple-700"
                            />
                            Allow as base in &quot;Customize Plan&quot;
                          </label>
                        </div>
                      </div>

                      {/* Delivery Days & Weekly Menu Template */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2.5">
                          <label className="text-xs font-extrabold uppercase tracking-wider text-stone-700 block">
                            Allowed Delivery Days
                          </label>
                          <div className="flex flex-wrap gap-1.5">
                            {ALL_DAYS.map((day) => {
                              const active = (form.allowedDeliveryDays || ALL_DAYS).includes(day);
                              return (
                                <button
                                  key={day}
                                  type="button"
                                  onClick={() => toggleDay(day)}
                                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                                    active
                                      ? 'bg-purple-700 text-white border-purple-700'
                                      : 'bg-white text-stone-500 border-stone-200 hover:border-stone-400'
                                  }`}
                                >
                                  {DAY_LABELS[day]}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-2.5">
                          <label className="text-xs font-extrabold uppercase tracking-wider text-stone-700 block">
                            Weekly Dish Menu Template
                          </label>
                          <select
                            value={form.menuTemplate || 'standard'}
                            onChange={(e) => setForm({ ...form, menuTemplate: e.target.value as any })}
                            className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-xs font-bold"
                          >
                            <option value="basic">Basic Menu (Single Sabzi List)</option>
                            <option value="standard">Standard Menu (Sabzi Set 1 &amp; Set 2)</option>
                            <option value="premium">Premium Menu (2 Sets + Sat Specials)</option>
                          </select>
                          <p className="text-[10px] text-stone-500">
                            Controls which weekly dish names customers pick from in Customize Meal.
                          </p>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Custom Feature Bullets (optional override) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-stone-700">
                        Custom Feature Bullets <span className="text-stone-400 font-normal">(optional — leave blank to auto-generate)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, features: [...(form.features || []), ''] })}
                        className="text-xs font-bold text-purple-700 hover:text-purple-900 flex items-center gap-1"
                      >
                        <Plus size={12} /> Add bullet
                      </button>
                    </div>
                    {(form.features || []).map((feat, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={feat}
                          onChange={(e) => {
                            const next = [...(form.features || [])];
                            next[idx] = e.target.value;
                            setForm({ ...form, features: next });
                          }}
                          placeholder={`Feature #${idx + 1}`}
                          className="flex-1 px-3 py-1.5 text-xs font-medium border border-stone-200 rounded-lg focus:outline-none focus:border-purple-600"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setForm({ ...form, features: (form.features || []).filter((_, i) => i !== idx) })
                          }
                          className="text-stone-400 hover:text-rose-600 p-1"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right Column: Live Customer Card Preview */}
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-widest text-stone-400 block">
                    Live Customer Card Preview
                  </span>
                  <div className="rounded-3xl border-2 border-purple-200 bg-gradient-to-b from-purple-50/40 to-white p-6 shadow-sm space-y-5 sticky top-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-xl font-black text-stone-900">{form.name || 'New Plan Name'}</h4>
                        {form.description && (
                          <p className="text-xs text-stone-500 mt-1">{form.description}</p>
                        )}
                      </div>
                      {form.badge && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-purple-600 text-white shrink-0">
                          <Sparkles size={10} /> {form.badge}
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-black text-stone-900">${form.price || 0}</span>
                      <span className="text-xs font-semibold text-stone-500">CAD / month</span>
                    </div>

                    <ul className="space-y-2 text-xs text-stone-700 font-medium">
                      {generatePreviewFeatures(form).map((line, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <Check size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="pt-2">
                      <div className="w-full py-2.5 rounded-xl bg-stone-900 text-white text-center text-xs font-bold">
                        Subscribe Now
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="mt-6 pt-4 border-t border-stone-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-bold text-white bg-purple-700 hover:bg-purple-800 rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingKey ? 'Save Changes' : 'Create Plan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPlansManager;

