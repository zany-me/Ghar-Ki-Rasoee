import React, { useState, useRef, useEffect } from 'react';
import Navbar from './Navbar';
import Footer from './Footer';
import { Outlet, useLocation } from 'react-router-dom';
import { useCity } from '../../context/CityContext';
import { MapPin, Search, X, Check, AlertCircle } from 'lucide-react';

const MainLayout: React.FC = () => {
  const {
    selectedCity,
    selectCity,
    isCityModalOpen,
    closeCityModal,
    cityCategories,
    supportedCities
  } = useCity();
  const location = useLocation();

  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectCity = (city: string) => {
    selectCity(city);
    setSearchQuery('');
    setShowDropdown(false);
  };

  // Filter admin-configured supported cities
  const filteredCities = supportedCities.filter((c) =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const bypassPaths = ['/login', '/register'];
  const isBypassed = bypassPaths.includes(location.pathname);

  // Show modal if not selected or if user clicked to change city
  const showCityModal = (!selectedCity && !isBypassed) || isCityModalOpen;

  // Group cities dynamically by every configured delivery zone
  const zoneStyles = [
    { dot: 'bg-emerald-500', pill: 'text-emerald-700 bg-emerald-50', active: 'bg-primary text-white shadow-md shadow-primary/20 ring-2 ring-primary/30', hover: 'hover:bg-emerald-50 hover:text-emerald-700', tag: 'bg-emerald-100 text-emerald-800' },
    { dot: 'bg-blue-500', pill: 'text-blue-700 bg-blue-50', active: 'bg-blue-600 text-white shadow-md shadow-blue-600/20 ring-2 ring-blue-600/30', hover: 'hover:bg-blue-50 hover:text-blue-700', tag: 'bg-blue-100 text-blue-800' },
    { dot: 'bg-purple-500', pill: 'text-purple-700 bg-purple-50', active: 'bg-purple-600 text-white shadow-md shadow-purple-600/20 ring-2 ring-purple-600/30', hover: 'hover:bg-purple-50 hover:text-purple-700', tag: 'bg-purple-100 text-purple-800' },
    { dot: 'bg-amber-500', pill: 'text-amber-700 bg-amber-50', active: 'bg-amber-600 text-white shadow-md shadow-amber-600/20 ring-2 ring-amber-600/30', hover: 'hover:bg-amber-50 hover:text-amber-700', tag: 'bg-amber-100 text-amber-800' },
    { dot: 'bg-rose-500', pill: 'text-rose-700 bg-rose-50', active: 'bg-rose-600 text-white shadow-md shadow-rose-600/20 ring-2 ring-rose-600/30', hover: 'hover:bg-rose-50 hover:text-rose-700', tag: 'bg-rose-100 text-rose-800' },
    { dot: 'bg-teal-500', pill: 'text-teal-700 bg-teal-50', active: 'bg-teal-600 text-white shadow-md shadow-teal-600/20 ring-2 ring-teal-600/30', hover: 'hover:bg-teal-50 hover:text-teal-700', tag: 'bg-teal-100 text-teal-800' },
  ];
  const zoneKeys = Object.keys(cityCategories);
  const zoneGroups = zoneKeys
    .map((zoneKey, idx) => ({
      zoneKey,
      name: cityCategories[zoneKey]?.name || zoneKey,
      cities: supportedCities.filter((c) => c.categoryKey === zoneKey),
      style: zoneStyles[idx % zoneStyles.length],
    }))
    .filter((group) => group.cities.length > 0);

  return (
    <>
      <Navbar />
      <main className="flex-grow">
        <Outlet />
      </main>
      <Footer />

      {showCityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col border border-gray-100 p-6 md:p-8 animate-in zoom-in-95 duration-200 relative max-h-[92vh] overflow-y-auto">
            {/* Close Button if a city is already selected */}
            {selectedCity && (
              <button
                type="button"
                onClick={closeCityModal}
                className="absolute top-5 right-5 p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                title="Close"
              >
                <X size={20} />
              </button>
            )}

            {/* Branding Header */}
            <div className="text-center">
              <h1 className="text-3xl font-black text-primary tracking-tight">Ghar Ki Rasoee</h1>
              <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1 mb-5">
                Fresh Indian Tiffin Service • British Columbia
              </p>

              <div className="bg-red-50 text-primary w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-3 border border-red-100 shadow-sm">
                <MapPin size={28} className="animate-bounce" />
              </div>

              <h2 className="text-xl font-extrabold text-text-primary mb-1">Select Your Delivery City</h2>
              <p className="text-xs sm:text-sm text-text-secondary max-w-sm mx-auto mb-5 leading-relaxed">
                Menus and subscription pricing vary by region. Please select your delivery city in British Columbia.
              </p>
            </div>

            {/* City Search Area */}
            <div className="space-y-5">
              <div className="relative max-w-md mx-auto w-full" ref={dropdownRef}>
                <div className="relative flex items-center">
                  <span className="absolute left-4 text-gray-400">
                    <Search size={18} />
                  </span>
                  <input
                    type="text"
                    placeholder="Search supported cities (e.g. Vancouver, Surrey)..."
                    className="w-full pl-11 pr-10 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-primary/20 focus:bg-white transition-all shadow-inner"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setShowDropdown(true);
                    }}
                    onFocus={() => setShowDropdown(true)}
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-4 text-gray-400 hover:text-gray-600"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                {/* Dropdown Suggestions */}
                {showDropdown && (
                  <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-gray-200 rounded-2xl shadow-2xl z-50 max-h-60 overflow-y-auto divide-y divide-gray-100">
                    {filteredCities.length > 0 ? (
                      filteredCities.map((cityObj) => {
                        const isSelected = selectedCity?.toLowerCase() === cityObj.name.toLowerCase();
                        return (
                          <button
                            key={cityObj.name}
                            type="button"
                            onClick={() => handleSelectCity(cityObj.name)}
                            className={`w-full px-5 py-3 text-left text-sm font-semibold transition-colors flex items-center justify-between ${
                              isSelected ? 'bg-red-50 text-primary font-bold' : 'text-gray-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <MapPin size={14} className={isSelected ? 'text-primary' : 'text-gray-400'} />
                              {cityObj.name}
                            </span>
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                                zoneStyles[Math.max(0, zoneKeys.indexOf(cityObj.categoryKey)) % zoneStyles.length].tag
                              }`}
                            >
                              {cityObj.categoryName}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      searchQuery.trim().length > 0 && (
                        <div className="px-5 py-4 text-center space-y-1">
                          <AlertCircle size={20} className="text-amber-500 mx-auto mb-1" />
                          <p className="text-xs font-bold text-slate-700">Service Not Available in &quot;{searchQuery}&quot;</p>
                          <p className="text-[11px] text-slate-400">
                            We currently deliver to configured cities in British Columbia. Please select from the list below.
                          </p>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* Grouped Serviceable Cities (Dynamic Zones) */}
              <div className="space-y-4 pt-1">
                {zoneGroups.map((group, gIdx) => (
                  <div key={group.zoneKey} className={gIdx > 0 ? 'pt-3 border-t border-slate-100' : ''}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-black text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${group.style.dot}`}></span>
                        {group.name}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${group.style.pill}`}>
                        {group.cities.length} {group.cities.length === 1 ? 'city' : 'cities'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.cities.map((c) => {
                        const isSelected = selectedCity?.toLowerCase() === c.name.toLowerCase();
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => handleSelectCity(c.name)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 ${
                              isSelected
                                ? group.style.active
                                : `bg-slate-100 ${group.style.hover} text-slate-700`
                            }`}
                          >
                            {isSelected && <Check size={12} strokeWidth={3} />}
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MainLayout;
