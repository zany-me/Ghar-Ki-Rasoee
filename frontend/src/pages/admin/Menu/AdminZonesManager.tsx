import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { ENV } from '../../../config/env.config';
import { useAuth } from '../../../context/AuthContext';
import { toast } from 'sonner';
import {
  Plus,
  Edit3,
  Trash2,
  RefreshCw,
  MapPin,
  X,
  Truck,
  DollarSign,
} from 'lucide-react';
import NumberInput from '../../../components/common/NumberInput';

interface ZoneDeliverySettings {
  minAmountForFreeDelivery: number;
  deliveryFee: number;
  deliveryFeePerSelectedDay?: number;
}

export interface AdminZone {
  key: string;
  name: string;
  cities: string[];
  deliveryFeeSettings: ZoneDeliverySettings;
  planPrices: Record<string, number>;
}

interface ZonePlanSummary {
  key: string;
  name: string;
  price: number;
  status: string;
}

interface Props {
  onZonesChanged?: () => void;
  onJumpToPlans?: () => void;
}

const ZONE_THEMES = [
  {
    card: 'border-sky-200 border-l-4 border-l-sky-500 bg-gradient-to-b from-sky-50/35 via-white to-white',
    label: 'text-sky-700',
    badge: 'bg-sky-100 text-sky-800',
    chip: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    card: 'border-purple-200 border-l-4 border-l-purple-500 bg-gradient-to-b from-purple-50/35 via-white to-white',
    label: 'text-purple-700',
    badge: 'bg-purple-100 text-purple-800',
    chip: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  {
    card: 'border-emerald-200 border-l-4 border-l-emerald-500 bg-gradient-to-b from-emerald-50/35 via-white to-white',
    label: 'text-emerald-700',
    badge: 'bg-emerald-100 text-emerald-800',
    chip: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    card: 'border-amber-200 border-l-4 border-l-amber-500 bg-gradient-to-b from-amber-50/35 via-white to-white',
    label: 'text-amber-700',
    badge: 'bg-amber-100 text-amber-800',
    chip: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    card: 'border-rose-200 border-l-4 border-l-rose-500 bg-gradient-to-b from-rose-50/35 via-white to-white',
    label: 'text-rose-700',
    badge: 'bg-rose-100 text-rose-800',
    chip: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    card: 'border-teal-200 border-l-4 border-l-teal-500 bg-gradient-to-b from-teal-50/35 via-white to-white',
    label: 'text-teal-700',
    badge: 'bg-teal-100 text-teal-800',
    chip: 'bg-teal-50 text-teal-800 border-teal-200',
  },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

const AdminZonesManager: React.FC<Props> = ({ onZonesChanged, onJumpToPlans }) => {
  const { user } = useAuth();
  const [zones, setZones] = useState<AdminZone[]>([]);
  const [plans, setPlans] = useState<ZonePlanSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState(false);
  const [cityInput, setCityInput] = useState('');
  const [form, setForm] = useState<AdminZone>({
    key: '',
    name: '',
    cities: [],
    deliveryFeeSettings: { minAmountForFreeDelivery: 150, deliveryFee: 15, deliveryFeePerSelectedDay: 2.5 },
    planPrices: { customizableBase: 0 },
  });

  const fetchZones = useCallback(async () => {
    try {
      setLoading(true);
      const token = await user?.getIdToken();
      const res = await axios.get(`${ENV.API_URL}/admin/zones`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data.success) {
        setZones(res.data.data.zones || []);
        setPlans(res.data.data.plans || []);
      }
    } catch (err) {
      console.error('Failed to load zones:', err);
      toast.error('Failed to load delivery zones');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) fetchZones();
  }, [user, fetchZones]);

  const openCreateModal = () => {
    setEditingKey(null);
    setManualKey(false);
    setCityInput('');
    const initialPlanPrices: Record<string, number> = { customizableBase: 0 };
    plans.forEach((p) => {
      initialPlanPrices[p.key] = p.price;
    });
    setForm({
      key: '',
      name: '',
      cities: [],
      deliveryFeeSettings: { minAmountForFreeDelivery: 150, deliveryFee: 15, deliveryFeePerSelectedDay: 2.5 },
      planPrices: initialPlanPrices,
    });
    setModalOpen(true);
  };

  const openEditModal = (zone: AdminZone) => {
    setEditingKey(zone.key);
    setManualKey(true);
    setCityInput('');
    const mergedPrices: Record<string, number> = { customizableBase: 0, ...(zone.planPrices || {}) };
    plans.forEach((p) => {
      if (mergedPrices[p.key] === undefined) mergedPrices[p.key] = p.price;
    });
    setForm({
      ...zone,
      cities: [...(zone.cities || [])],
      deliveryFeeSettings: { ...zone.deliveryFeeSettings },
      planPrices: mergedPrices,
    });
    setModalOpen(true);
  };

  const handleAddCityToForm = () => {
    const entries = cityInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!entries.length) return;

    const existingOtherCities = new Map<string, string>();
    zones.forEach((z) => {
      if (z.key === editingKey) return;
      z.cities.forEach((c) => existingOtherCities.set(c.toLowerCase().trim(), z.name));
    });

    const next = [...form.cities];
    for (const city of entries) {
      const lower = city.toLowerCase();
      if (existingOtherCities.has(lower)) {
        toast.error(`"${city}" is already in ${existingOtherCities.get(lower)}. Remove it there first.`);
        continue;
      }
      if (!next.some((c) => c.toLowerCase() === lower)) {
        next.push(city);
      }
    }
    setForm({ ...form, cities: next });
    setCityInput('');
  };

  const applyOffsetToAllPlans = (offset: number) => {
    const nextPrices = { ...form.planPrices };
    plans.forEach((p) => {
      nextPrices[p.key] = Math.max(0, Number((p.price + offset).toFixed(2)));
    });
    setForm({ ...form, planPrices: nextPrices });
    toast.success(`Applied ${offset >= 0 ? `+$${offset}` : `-$${Math.abs(offset)}`} to all plans for this zone`);
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Zone name is required');
      return;
    }
    try {
      setSaving(true);
      const token = await user?.getIdToken();
      const perDay = Number(form.deliveryFeeSettings.deliveryFeePerSelectedDay ?? 0);
      const payload = {
        ...form,
        deliveryFeeSettings: {
          minAmountForFreeDelivery: Number(form.deliveryFeeSettings.minAmountForFreeDelivery ?? 0),
          deliveryFeePerSelectedDay: perDay,
          deliveryFee: Number((perDay * 6).toFixed(2)),
        },
      };
      if (editingKey) {
        await axios.put(`${ENV.API_URL}/admin/zones/${editingKey}`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        toast.success(`Updated zone "${form.name}"`);
      } else {
        await axios.post(`${ENV.API_URL}/admin/zones`, payload, {
          headers: { Authorization: `Bearer ${token}` },
        });
        toast.success(`Created zone "${form.name}"`);
      }
      setModalOpen(false);
      await fetchZones();
      onZonesChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save delivery zone');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteZone = async (zone: AdminZone) => {
    if (zones.length <= 1) {
      toast.error('At least one delivery zone must remain active.');
      return;
    }
    if (!window.confirm(`Delete delivery zone "${zone.name}" (${zone.cities.length} cities)?`)) return;
    try {
      const token = await user?.getIdToken();
      await axios.delete(`${ENV.API_URL}/admin/zones/${zone.key}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      toast.success(`Deleted zone "${zone.name}"`);
      await fetchZones();
      onZonesChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to delete zone');
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl border border-stone-200/60 p-12 text-center">
        <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-stone-500 mt-3 font-medium">Loading delivery zones...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="bg-white rounded-3xl border border-stone-200/60 p-6 sm:p-8 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 pb-5">
          <div>
            <span className="text-[10px] font-extrabold tracking-widest text-teal-800 bg-teal-100 border border-teal-200 px-2.5 py-0.5 rounded-md uppercase">
              Dynamic Geographic Tiering
            </span>
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-stone-900 mt-1">
              City Pricing &amp; Delivery Zones
            </h2>
            <p className="text-stone-500 text-xs mt-1 max-w-2xl">
              Create unlimited delivery zones (e.g. Local Surrey, Metro Vancouver, Fraser Valley), assign cities, set daily delivery rates, and configure per-plan pricing for each location.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchZones}
              className="px-3.5 py-2 text-xs font-semibold text-stone-600 bg-stone-50 border border-stone-200 rounded-xl hover:bg-stone-100 transition flex items-center gap-1.5"
            >
              <RefreshCw size={13} />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shadow-sm transition flex items-center gap-1.5"
            >
              <Plus size={14} />
              Add New Zone
            </button>
          </div>
        </div>

        {/* Zones Flex Grid (flexible 1-3 per row, max 4 per row on desktop) */}
        <div className="flex flex-wrap gap-4">
          {zones.map((zone, idx) => {
            const theme = ZONE_THEMES[idx % ZONE_THEMES.length];
            const dailyRate =
              zone.deliveryFeeSettings.deliveryFeePerSelectedDay ??
              Number(((zone.deliveryFeeSettings.deliveryFee || 15) / 6).toFixed(2));

            return (
              <div
                key={zone.key}
                className={`flex-1 basis-full sm:basis-[calc(50%-0.5rem)] xl:basis-[calc(25%-0.75rem)] min-w-[260px] rounded-2xl border p-4 space-y-3 flex flex-col justify-between transition hover:shadow-md ${theme.card}`}
              >
                <div className="space-y-3">
                  {/* Header */}
                  <div className="flex items-start justify-between gap-2 border-b border-stone-200/50 pb-2.5">
                    <div className="min-w-0">
                      <span className={`text-[9px] font-bold uppercase tracking-wider block ${theme.label}`}>
                        Delivery Zone
                      </span>
                      <h3 className="text-sm sm:text-base font-bold text-stone-900 truncate">{zone.name}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-md ${theme.badge}`}>
                        {zone.key}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditModal(zone)}
                        title="Edit zone"
                        className="p-1 text-stone-600 hover:text-teal-700 hover:bg-teal-50 rounded-lg transition"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteZone(zone)}
                        disabled={zones.length <= 1}
                        title={zones.length <= 1 ? 'Cannot delete the only zone' : 'Delete zone'}
                        className={`p-1 rounded-lg transition ${
                          zones.length <= 1
                            ? 'text-stone-300 cursor-not-allowed'
                            : 'text-stone-500 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Cities */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider flex items-center gap-1">
                        <MapPin size={11} /> Cities
                      </span>
                      <span className="text-[10px] text-stone-400 font-semibold">{zone.cities.length}</span>
                    </div>
                    <div className="flex flex-wrap gap-1 p-2 bg-white border border-stone-200/80 rounded-xl min-h-[38px]">
                      {zone.cities.length > 0 ? (
                        zone.cities.map((city) => (
                          <span
                            key={city}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${theme.chip}`}
                          >
                            {city}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-stone-400 italic">No cities — click Edit</span>
                      )}
                    </div>
                  </div>

                  {/* Plan Prices in this Zone */}
                  <div className="space-y-1.5 pt-2 border-t border-stone-200/50">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-stone-600 uppercase tracking-wider flex items-center gap-1">
                        <DollarSign size={11} /> Plan Prices
                      </span>
                      {onJumpToPlans && (
                        <button
                          type="button"
                          onClick={onJumpToPlans}
                          className="text-[10px] font-bold text-purple-700 hover:underline"
                        >
                          Plans →
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {plans.map((p) => (
                        <div
                          key={p.key}
                          className="bg-white px-2.5 py-1.5 rounded-lg border border-stone-200/80 flex items-center justify-between gap-1.5 min-w-0"
                        >
                          <span className="text-[11px] font-semibold text-stone-600 truncate">{p.name}</span>
                          <span className="text-[11px] font-black text-stone-900 shrink-0">
                            ${zone.planPrices?.[p.key] ?? p.price}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Delivery Fee Summary */}
                <div className="grid grid-cols-3 gap-1.5 pt-2.5 border-t border-stone-200/50 text-center">
                  <div className="bg-white/90 border border-stone-200/70 rounded-lg p-1.5">
                    <span className="text-[8px] font-bold text-stone-400 uppercase block">Free At</span>
                    <span className="text-[11px] font-black text-stone-900">
                      ${zone.deliveryFeeSettings.minAmountForFreeDelivery}
                    </span>
                  </div>
                  <div className="bg-white/90 border border-stone-200/70 rounded-lg p-1.5">
                    <span className="text-[8px] font-bold text-stone-400 uppercase block">Daily Fee</span>
                    <span className="text-[11px] font-black text-stone-900">${dailyRate}/d</span>
                  </div>
                  <div className="bg-white/90 border border-stone-200/70 rounded-lg p-1.5">
                    <span className="text-[8px] font-bold text-stone-400 uppercase block">Custom</span>
                    <span className="text-[11px] font-black text-amber-700">
                      ${zone.planPrices?.customizableBase ?? 0}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Create / Edit Zone Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-stone-200">
            <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  {editingKey ? `Edit Delivery Zone: ${form.name}` : 'Create New Delivery Zone'}
                </h3>
                <p className="text-xs text-stone-500">
                  Assign cities, delivery fees, and per-plan prices. Syncs live to storefront, city selector, and Stripe checkout.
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

            <form onSubmit={handleSaveZone} className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">Zone Name *</label>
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
                    placeholder="e.g. Fraser Valley, Tri-Cities, Downtown"
                    className="w-full px-3.5 py-2 text-sm font-semibold border border-stone-200 rounded-xl focus:outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-stone-700 block mb-1">
                    Zone Key {editingKey && <span className="text-stone-400 font-normal">(locked)</span>}
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editingKey)}
                    value={form.key}
                    onChange={(e) => {
                      setManualKey(true);
                      setForm({ ...form, key: slugify(e.target.value) });
                    }}
                    placeholder="fraser-valley"
                    className="w-full px-3.5 py-2 text-sm font-mono border border-stone-200 rounded-xl bg-stone-50 disabled:opacity-60 focus:outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              {/* Cities */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold uppercase tracking-wider text-stone-700">
                    Assigned Cities ({form.cities.length})
                  </label>
                  <span className="text-[10px] text-stone-400">Comma-separated or press Enter</span>
                </div>
                <div className="flex flex-wrap gap-1.5 p-3 bg-white border border-stone-200 rounded-xl min-h-[52px]">
                  {form.cities.map((city, cIdx) => (
                    <span
                      key={cIdx}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200"
                    >
                      <span>{city}</span>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, cities: form.cities.filter((_, i) => i !== cIdx) })}
                        className="text-stone-400 hover:text-rose-600"
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  {form.cities.length === 0 && (
                    <span className="text-xs text-stone-400">Add cities like Abbotsford, Mission, Chilliwack...</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={cityInput}
                    onChange={(e) => setCityInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCityToForm();
                      }
                    }}
                    placeholder="e.g. Coquitlam, Port Moody, Delta"
                    className="flex-1 px-3.5 py-2 text-xs font-semibold bg-white border border-stone-200 rounded-xl focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={handleAddCityToForm}
                    className="px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl transition"
                  >
                    + Add City
                  </button>
                </div>
              </div>

              {/* Delivery Fee Rules */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200/80 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                  <Truck size={13} /> Delivery Fee Rules
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 block mb-1">Free Threshold ($)</label>
                    <NumberInput
                      min={0}
                      value={form.deliveryFeeSettings.minAmountForFreeDelivery}
                      onChange={(val) =>
                        setForm({
                          ...form,
                          deliveryFeeSettings: { ...form.deliveryFeeSettings, minAmountForFreeDelivery: val },
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 block mb-1">Daily Delivery Rate ($/day)</label>
                    <NumberInput
                      min={0}
                      step="0.01"
                      value={
                        form.deliveryFeeSettings.deliveryFeePerSelectedDay ??
                        Number(((form.deliveryFeeSettings.deliveryFee || 15) / 6).toFixed(2))
                      }
                      onChange={(val) =>
                        setForm({
                          ...form,
                          deliveryFeeSettings: { ...form.deliveryFeeSettings, deliveryFeePerSelectedDay: val },
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-stone-600 block mb-1">Build Your Own Base ($)</label>
                    <NumberInput
                      min={0}
                      value={form.planPrices?.customizableBase ?? 0}
                      onChange={(val) =>
                        setForm({
                          ...form,
                          planPrices: { ...form.planPrices, customizableBase: val },
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-stone-200 rounded-xl text-sm font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Per-Plan Pricing for this Zone */}
              <div className="p-4 rounded-2xl bg-teal-50/40 border border-teal-200/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-teal-900">
                    Plan Prices for This Zone (CAD/mo)
                  </h4>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-semibold text-stone-500">Quick offset:</span>
                    {[0, 10, 20, 30].map((offset) => (
                      <button
                        key={offset}
                        type="button"
                        onClick={() => applyOffsetToAllPlans(offset)}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-teal-200 text-teal-800 hover:bg-teal-100 transition"
                      >
                        {offset === 0 ? 'Default' : `+$${offset}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {plans.map((p) => (
                    <div key={p.key} className="bg-white p-3 rounded-xl border border-stone-200/80">
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-stone-800 truncate">{p.name}</label>
                        <span className="text-[10px] text-stone-400">base ${p.price}</span>
                      </div>
                      <div className="relative flex items-center">
                        <span className="absolute left-3 text-stone-400 text-xs font-bold">$</span>
                        <NumberInput
                          min={0}
                          value={form.planPrices?.[p.key] ?? p.price}
                          onChange={(val) =>
                            setForm({
                              ...form,
                              planPrices: { ...form.planPrices, [p.key]: val },
                            })
                          }
                          className="w-full pl-7 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-sm font-bold"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Footer */}
              <div className="pt-4 border-t border-stone-100 flex items-center justify-end gap-2.5">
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
                  className="px-5 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingKey ? 'Save Zone' : 'Create Zone'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminZonesManager;

