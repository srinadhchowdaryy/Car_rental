import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, ArrowDownToLine, ArrowRight, BadgeIndianRupee, CalendarDays, CarFront,
  Check, ChevronDown, CircleDollarSign, ClipboardList, FileText, Fuel, Gauge,
  LayoutDashboard, LogOut, MapPinned, Mic, Plus, Search, ShieldCheck, UserRound, Users, Volume2, Wrench,
  Square, X,
} from 'lucide-react';
import L from 'leaflet';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import { getCarPhoto } from './carImages.js';

const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? '' : 'http://localhost:4000');
const ROLE_LABELS = { owner_admin: 'Owner / Admin', staff: 'Staff', customer: 'Customer' };
const CURRENCY = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const TODAY = new Date().toISOString().slice(0, 10);

const PAGE_OPTIONS = {
  owner_admin: [
    ['overview', 'Overview', LayoutDashboard], ['fleet', 'Fleet', CarFront],
    ['tracking', 'Live tracking', MapPinned], ['bookings', 'Bookings', ClipboardList], ['employees', 'Employees', Users],
    ['accounts', 'Accounts', UserRound], ['expenses', 'Expenses', CircleDollarSign], ['reports', 'Reports', Activity],
  ],
  staff: [['fleet', 'Fleet', CarFront], ['tracking', 'Live tracking', MapPinned], ['bookings', 'Bookings', ClipboardList]],
  customer: [['cars', 'Browse cars', CarFront], ['my-bookings', 'My bookings', ClipboardList], ['assistant', 'Trip assistant', Mic]],
};

async function api(path, options = {}) {
  const headers = new Headers(options.headers ?? {});
  if (options.body && !(options.body instanceof FormData) && !(options.body instanceof Blob)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_URL}${path}`, { ...options, headers, credentials: 'include' });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'The request could not be completed');
  return data;
}

function money(value) { return CURRENCY.format(Number(value ?? 0)); }
function shortDate(value) {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(value));
}
function dateTime(value) {
  if (!value) return 'Not set';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
function dateInput(offsetDays = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}
function formatStatus(status) { return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function initialPage(role) { return role === 'customer' ? 'cars' : role === 'staff' ? 'bookings' : 'overview'; }

function CarPhoto({ car, imageClassName, iconSize = 48, showSource = false }) {
  const [failed, setFailed] = useState(false);
  const photo = getCarPhoto(car);
  if (!photo || failed) return <CarFront size={iconSize} />;
  return <>
    <img className={imageClassName} src={photo.src} alt={`${car.brand} ${car.model}`} loading="lazy" onError={() => setFailed(true)} />
    {showSource && photo.source && <a className="car-photo-source" href={photo.source} target="_blank" rel="noreferrer" aria-label={`Image source for ${car.brand} ${car.model}`}>Photo source</a>}
  </>;
}

function AccountDialog({ mode, setMode, onClose, onSignedIn }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [callConsent, setCallConsent] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const body = { email: form.get('email'), password: form.get('password') };
    if (mode === 'register') {
      body.phone = form.get('phone') || undefined;
      body.mileage_alert_consent = form.get('mileage_alert_consent') === 'on';
    }
    try {
      const { user } = await api(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      onSignedIn(user);
    } catch (requestError) {
      setError(requestError.message);
    } finally { setBusy(false); }
  }

  return <div className="account-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title">
      <button className="account-close" type="button" onClick={onClose} aria-label="Close"><X size={19} /></button>
      <p className="public-kicker">WAYFARE ACCOUNT</p>
      <h2 id="account-title" className="public-serif">{mode === 'register' ? 'Make room for a getaway.' : 'Welcome back.'}</h2>
      <p className="account-intro">{mode === 'register' ? 'Create an account to request and manage your bookings.' : 'Sign in to continue to your bookings or garage workspace.'}</p>
      <form className="account-form" onSubmit={submit}>
        <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
        <label>Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 12 : 1} maxLength="128" placeholder={mode === 'register' ? 'At least 12 characters' : 'Your password'} required /></label>
        {mode === 'register' && <>
          <label>Mobile number for trip alerts<input name="phone" type="tel" autoComplete="tel" pattern="[+][1-9][0-9]{7,14}" placeholder="+91 98765 43210" required={callConsent} /></label>
          <label className="consent-label"><input name="mileage_alert_consent" type="checkbox" checked={callConsent} onChange={(event) => setCallConsent(event.target.checked)} /><span>I agree to one automated call if my rental car exceeds 300 km in a rolling 24-hour period.</span></label>
        </>}
        {error && <p className="alert-error" role="alert">{error}</p>}
        <button className="public-button dark full" disabled={busy}>{busy ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}<ArrowRight size={17} /></button>
      </form>
      <p className="account-switch">{mode === 'register' ? 'Already have an account?' : 'New to Wayfare?'} <button type="button" onClick={() => { setError(''); setCallConsent(false); setMode(mode === 'register' ? 'login' : 'register'); }}>{mode === 'register' ? 'Sign in' : 'Create an account'}</button></p>
      <p className="account-staff">Staff and garage admins can use this same sign-in form.</p>
    </section>
  </div>;
}

function PublicHome({ onSignedIn }) {
  const [cars, setCars] = useState([]);
  const [loadingCars, setLoadingCars] = useState(true);
  const [carError, setCarError] = useState('');
  const [accountMode, setAccountMode] = useState(null);
  const [showAllCars, setShowAllCars] = useState(false);
  const [startDate, setStartDate] = useState(dateInput(1));
  const [endDate, setEndDate] = useState(dateInput(2));
  const [vehicleType, setVehicleType] = useState('');

  useEffect(() => {
    let active = true;
    api('/api/cars').then(({ cars: results }) => { if (active) setCars(results); })
      .catch(() => { if (active) setCarError('The fleet is temporarily unavailable. Please try again soon.'); })
      .finally(() => { if (active) setLoadingCars(false); });
    return () => { active = false; };
  }, []);

  async function searchFleet(event) {
    event.preventDefault();
    setCarError('');
    if (endDate <= startDate) {
      setCarError('Choose a return date after your pickup date.');
      return;
    }
    const params = new URLSearchParams({
      start_at: new Date(`${startDate}T09:00:00`).toISOString(),
      end_at: new Date(`${endDate}T09:00:00`).toISOString(),
    });
    if (vehicleType) params.set('type', vehicleType);
    setLoadingCars(true);
    try {
      const { cars: results } = await api(`/api/cars?${params}`);
      setCars(results);
      document.getElementById('fleet')?.scrollIntoView({ behavior: 'smooth' });
    } catch { setCarError('The fleet is temporarily unavailable. Please try again soon.'); }
    finally { setLoadingCars(false); }
  }

  return <main className="public-site">
    <header className="public-header">
      <a className="public-brand" href="#home" aria-label="Wayfare home"><span className="public-brand-mark"><CarFront size={21} /></span><span>wayfare<span className="brand-period">.</span></span></a>
      <nav className="public-nav" aria-label="Main navigation"><a href="#fleet">Our cars</a><a href="#how-it-works">How it works</a></nav>
      <div className="public-actions"><button className="public-text-button" onClick={() => setAccountMode('login')}>Admin sign in</button><button className="public-button dark" onClick={() => setAccountMode('register')}>Create account<ArrowRight size={16} /></button></div>
    </header>

    <section className="public-hero" id="home">
      <div className="public-hero-copy"><p className="public-kicker light">GOOD CARS. GOOD DAYS.</p><h1 className="public-serif">Car rental,<br />on your terms.</h1><p className="public-hero-subtitle">Find the right car for the road ahead. Straightforward booking, clear daily rates, and a real local team.</p><a className="hero-link" href="#fleet">Explore the fleet <ArrowRight size={16} /></a></div>
      <form className="fleet-search" onSubmit={searchFleet}>
        <div className="fleet-search-heading"><div><p className="public-kicker">START YOUR SEARCH</p><h2>Where are you headed?</h2></div><span className="search-mark"><CarFront size={19} /></span></div>
        <div className="fleet-search-fields"><label>Pickup date<input type="date" min={TODAY} value={startDate} onChange={(event) => setStartDate(event.target.value)} required /></label><label>Return date<input type="date" min={startDate} value={endDate} onChange={(event) => setEndDate(event.target.value)} required /></label><label>Vehicle type<select value={vehicleType} onChange={(event) => setVehicleType(event.target.value)}><option value="">Any type</option><option>Sedan</option><option>SUV</option><option>Hatchback</option><option>Van</option></select></label><button className="public-button dark" type="submit" disabled={loadingCars}>{loadingCars ? 'Searching…' : 'Find a car'}<ArrowRight size={17} /></button></div>
      </form>
      <div className="hero-index"><span>WAYFARE CAR RENTALS</span><span>01 — YOUR NEXT DRIVE</span></div>
    </section>

    <section className="fleet-section" id="fleet">
      <div className="public-section-heading"><div><p className="public-kicker">A GOOD PLACE TO START</p><h2 className="public-serif">Find your kind of drive.</h2></div><p>Choose from well-kept cars for quick city trips, long weekends, and everything between.</p></div>
      {carError && <p className="fleet-notice" role="status">{carError}</p>}
      {loadingCars ? <div className="fleet-loading">Checking what’s available…</div> : cars.length ? <div className="public-car-grid">{(showAllCars ? cars : cars.slice(0, 3)).map((car) => <article className="public-car" key={car.id}>
        <div className="public-car-image"><CarPhoto car={car} imageClassName="public-car-photo" showSource /><span>{car.vehicle_type}</span></div>
        <div className="public-car-details"><div><h3>{car.brand} {car.model}</h3><p>{car.year} · {car.seats} seats · {car.transmission}</p></div><span className="car-availability">{car.status === 'available' ? 'Available' : formatStatus(car.status)}</span></div>
        <div className="public-car-bottom"><p><strong>{money(car.daily_rate_without_driver)}</strong><span> / day</span></p><button onClick={() => setAccountMode('register')} aria-label={`Book ${car.brand} ${car.model}`} title="Create an account to book"><ArrowRight size={18} /></button></div>
      </article>)}</div> : <div className="fleet-empty"><CarFront size={24} /><div><h3>{carError ? 'Fleet is temporarily unavailable' : 'The next great drive is nearly here.'}</h3><p>{carError ? 'Please check back soon.' : 'Our team is getting the cars ready. Check back soon to see the fleet.'}</p></div></div>}
      {cars.length > 3 && <button className="fleet-more" onClick={() => setShowAllCars(!showAllCars)}>{showAllCars ? 'Show fewer cars' : `See all ${cars.length} cars`}<ArrowRight size={16} /></button>}
    </section>

    <section className="journey-section" id="how-it-works"><div className="journey-photo" role="img" aria-label="Open road through a mountain landscape" /><div className="journey-copy"><p className="public-kicker">THE SIMPLE WAY TO GO</p><h2 className="public-serif">Less planning.<br />More being there.</h2><p>From choosing your car to confirming the trip, every step is clear. Our team is here when you need a hand.</p><div className="journey-steps"><div><span>01</span><p><strong>Choose your dates</strong>See which cars are ready when you are.</p></div><div><span>02</span><p><strong>Pick your car</strong>Compare details and daily rates before you decide.</p></div><div><span>03</span><p><strong>Request your booking</strong>We’ll confirm the details with you directly.</p></div></div><button className="public-button dark" onClick={() => document.getElementById('fleet')?.scrollIntoView({ behavior: 'smooth' })}>Explore available cars<ArrowRight size={16} /></button></div></section>

    <footer className="public-footer"><a className="public-brand" href="#home"><span className="public-brand-mark"><CarFront size={19} /></span><span>wayfare<span className="brand-period">.</span></span></a><p>Good cars for wherever life takes you.</p><button className="footer-admin" onClick={() => setAccountMode('login')}><ShieldCheck size={15} /> Staff & garage sign in</button></footer>
    {accountMode && <AccountDialog mode={accountMode} setMode={setAccountMode} onClose={() => setAccountMode(null)} onSignedIn={onSignedIn} />}
  </main>;
}

function Stat({ label, value, note, icon: Icon, tone = 'green' }) {
  return (
    <article className="stat-row">
      <span className={`stat-icon ${tone}`}><Icon size={18} /></span>
      <div className="min-w-0"><p className="text-sm text-[#718074]">{label}</p><p className="mt-1 text-[25px] font-semibold leading-tight text-[#17271f]">{value}</p>{note && <p className="mt-1 text-xs text-[#8a958b]">{note}</p>}</div>
    </article>
  );
}

function EmptyState({ title, detail }) {
  return <div className="empty-state"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#edf1e9]"><CarFront size={18} /></span><p className="mt-3 font-semibold">{title}</p><p className="mt-1 max-w-xs text-sm text-[#788378]">{detail}</p></div>;
}

function AppShell({ user, page, setPage, onLogout, children }) {
  const links = PAGE_OPTIONS[user.role] ?? [];
  const activeTitle = links.find(([key]) => key === page)?.[1] ?? 'Wayfare';
  return (
    <div className="min-h-screen bg-[#f3f5f2] text-[#18231e]">
      <aside className="sidebar">
        <div className="brand flex items-center gap-3 px-5 py-5"><span className="brand-mark"><CarFront size={21} /></span><span className="text-[19px] font-semibold">wayfare<span className="text-[#84a93e]">.</span></span></div>
        <p className="sidebar-caption">GARAGE WORKSPACE</p>
        <nav className="sidebar-nav">
          {links.map(([key, title, Icon]) => <button key={key} className={`nav-item ${page === key ? 'selected' : ''}`} onClick={() => setPage(key)}><Icon size={17} /><span>{title}</span></button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="account-chip"><span className="account-avatar">{user.email.slice(0, 1).toUpperCase()}</span><div className="min-w-0"><p className="truncate text-sm font-semibold">{user.email}</p><p className="mt-0.5 text-xs text-[#8d9b8f]">{ROLE_LABELS[user.role]}</p></div></div>
          <button className="nav-item mt-2 w-full" onClick={onLogout}><LogOut size={17} /><span>Sign out</span></button>
        </div>
      </aside>
      <div className="workspace-main">
        <header className="workspace-header"><div><p className="text-xs font-semibold uppercase tracking-[1.4px] text-[#839084]">WAYFARE / GARAGE</p><h1 className="mt-1 text-[21px] font-semibold">{activeTitle}</h1></div><div className="flex items-center gap-3"><span className="hidden items-center gap-2 text-xs text-[#788378] sm:flex"><span className="h-2 w-2 rounded-full bg-[#78a653]" /> Single garage</span><button className="mobile-signout" type="button" onClick={onLogout}><LogOut size={15} /><span>Sign out</span></button><span className="header-avatar">{user.email.slice(0, 1).toUpperCase()}</span></div></header>
        <nav className="mobile-nav" aria-label="Main navigation">{links.map(([key, title, Icon]) => <button key={key} className={page === key ? 'active' : ''} onClick={() => setPage(key)}><Icon size={16} /><span>{title}</span></button>)}</nav>
        <main className="content-area">{children}</main>
      </div>
    </div>
  );
}

function Overview({ summary, bookings, onNavigate }) {
  const currentMonth = new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' });
  const values = summary ?? {};
  const fleet = values.fleet ?? {};
  const today = values.today ?? {};
  return (
    <div className="page-stack animate-rise">
      <div className="page-heading"><div><p className="eyebrow-light">GARAGE AT A GLANCE</p><h2 className="display text-[34px]">Good morning.</h2><p className="mt-1 text-sm text-[#758176]">A live view of today and your business.</p></div><button className="secondary-button" onClick={() => onNavigate('reports')}><Activity size={16} /> View reports</button></div>
      {summary ? <>
        <div className="stat-grid">
          <Stat label="Available cars" value={fleet.available ?? 0} note={`${fleet.booked ?? 0} currently on bookings`} icon={CarFront} />
          <Stat label="Pickups today" value={today.pickups ?? 0} note={`${today.returns ?? 0} returns expected`} icon={CalendarDays} tone="lime" />
          <Stat label="Income · this month" value={money(values.income)} note={`${currentMonth}`} icon={BadgeIndianRupee} tone="blue" />
          <Stat label="Net profit · this month" value={money(values.netProfit)} note={`${money(values.expenses)} in expenses`} icon={CircleDollarSign} tone="orange" />
        </div>
        <div className="two-panel-grid">
          <section className="surface-panel"><div className="panel-heading"><div><h3>Fleet status</h3><p>Vehicles in the garage</p></div><button className="text-link" onClick={() => onNavigate('fleet')}>Open fleet <ArrowRight size={14} /></button></div><div className="fleet-summary"><div><span className="legend-dot available" />Available<strong>{fleet.available ?? 0}</strong></div><div><span className="legend-dot booked" />Booked / on trip<strong>{fleet.booked ?? 0}</strong></div><div><span className="legend-dot maintenance" />Maintenance<strong>{fleet.maintenance ?? 0}</strong></div></div></section>
          <section className="surface-panel"><div className="panel-heading"><div><h3>Latest bookings</h3><p>Most recently updated</p></div><button className="text-link" onClick={() => onNavigate('bookings')}>All bookings <ArrowRight size={14} /></button></div>{bookings.length ? <div className="compact-list">{bookings.slice(0, 4).map((booking) => <BookingCompact key={booking.id} booking={booking} />)}</div> : <p className="py-8 text-center text-sm text-[#879287]">No bookings yet.</p>}</section>
        </div>
      </> : <div className="surface-panel py-16 text-center text-sm text-[#879287]">Loading dashboard…</div>}
    </div>
  );
}

function BookingCompact({ booking }) {
  return <div className="compact-row"><span className="compact-car"><CarFront size={17} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{booking.brand} {booking.model}</p><p className="mt-0.5 text-xs text-[#829084]">{shortDate(booking.start_at)} · {booking.registration_number}</p></div><span className={`status-pill ${booking.status}`}>{formatStatus(booking.status)}</span></div>;
}

function FleetPage({ cars, user, filters, setFilters, onRefresh, notify }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  async function saveCar(event) {
    event.preventDefault();
    setBusy(true);
    const form = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of ['year', 'seats', 'odometer_km', 'daily_rate_without_driver', 'daily_rate_with_driver']) form[key] = Number(form[key]);
    form.traccar_device_id = form.traccar_device_id ? Number(form.traccar_device_id) : null;
    for (const key of ['insurance_due_date', 'service_due_date', 'photo_url']) if (!form[key]) form[key] = null;
    if (!form.condition_notes) form.condition_notes = null;
    try {
      await api(editing ? `/api/cars/${editing.id}` : '/api/cars', { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(form) });
      notify(editing ? 'Car details updated.' : 'Car added to fleet.');
      setShowForm(false); setEditing(null); onRefresh();
    } catch (error) { notify(error.message, true); }
    finally { setBusy(false); }
  }
  async function retireCar(car) {
    if (!window.confirm(`Retire ${car.brand} ${car.model} (${car.registration_number})?`)) return;
    try { await api(`/api/cars/${car.id}`, { method: 'DELETE' }); notify('Car retired.'); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  async function toggleMaintenance(car) {
    const status = car.status === 'maintenance' ? 'available' : 'maintenance';
    try {
      await api(`/api/cars/${car.id}/operational-status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      notify(`${car.brand} ${car.model} marked ${status === 'maintenance' ? 'for maintenance' : 'available'}.`);
      onRefresh();
    } catch (error) { notify(error.message, true); }
  }
  const editable = user.role === 'owner_admin';
  return (
    <div className="page-stack animate-rise">
      <div className="page-heading"><div><p className="eyebrow-light">THE GARAGE</p><h2 className="display text-[34px]">Fleet</h2><p className="mt-1 text-sm text-[#758176]">{cars.length} vehicles in your list</p></div>{editable && <button className="primary-button" onClick={() => { setEditing(null); setShowForm(!showForm); }}><Plus size={17} /> Add a car</button>}</div>
      {showForm && editable && <CarForm car={editing} busy={busy} onSubmit={saveCar} onCancel={() => { setShowForm(false); setEditing(null); }} />}
      <section className="surface-panel filter-bar">
        <label className="search-field"><Search size={16} /><input placeholder="Search brand, model or registration" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} /></label>
        <select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}><option value="">All types</option><option>Sedan</option><option>SUV</option><option>Hatchback</option><option>Van</option></select>
        <select value={filters.fuel} onChange={(event) => setFilters({ ...filters, fuel: event.target.value })}><option value="">All fuel</option><option>Petrol</option><option>Diesel</option><option>Electric</option><option>Hybrid</option></select>
        <select value={filters.seats} onChange={(event) => setFilters({ ...filters, seats: event.target.value })}><option value="">Any seats</option><option value="4">4+</option><option value="5">5+</option><option value="7">7+</option></select>
      </section>
      {cars.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Vehicle</th><th>Type / details</th><th>Daily rates</th><th>Condition</th><th>Service / insurance</th><th>Availability</th>{editable && <th>Actions</th>}</tr></thead><tbody>{cars.map((car) => <tr key={car.id}><td><div className="flex items-center gap-3"><span className="table-car-icon"><CarPhoto car={car} imageClassName="table-car-photo" iconSize={20} /></span><div><p className="font-semibold">{car.brand} {car.model}</p><p className="mt-1 text-xs text-[#839084]">{car.registration_number} · {car.year}</p></div></div></td><td><p>{car.vehicle_type} · {car.seats} seats</p><p className="mt-1 text-xs text-[#839084]">{car.fuel_type} · {car.transmission}</p><p className="mt-1 text-xs text-[#839084]">{Number(car.odometer_km).toLocaleString('en-IN')} km</p></td><td><p>{money(car.daily_rate_without_driver)} <span className="text-xs text-[#839084]">self</span></p><p className="mt-1">{money(car.daily_rate_with_driver)} <span className="text-xs text-[#839084]">with driver</span></p></td><td><span className={`status-pill ${car.condition_status === 'needs_repair' ? 'maintenance' : car.condition_status === 'fair' ? 'requested' : 'available'}`}>{formatStatus(car.condition_status)}</span><p className="mt-1 max-w-[190px] text-xs text-[#839084]">{car.condition_notes || 'No condition notes'}</p><p className="mt-1 text-[10px] text-[#9aa49a]">Checked {shortDate(car.condition_checked_at)}</p></td><td><p className="text-xs">Service: {shortDate(car.service_due_date)}</p><p className="mt-1 text-xs">Insurance: {shortDate(car.insurance_due_date)}</p></td><td><span className={`status-pill ${car.status}`}>{formatStatus(car.status)}</span></td>{editable && <td><div className="flex flex-wrap gap-2"><button className="table-action" onClick={() => { setEditing(car); setShowForm(true); }}>Edit</button>{!['booked', 'on_trip'].includes(car.status) && <button className="table-action" onClick={() => toggleMaintenance(car)}>{car.status === 'maintenance' ? 'Mark available' : 'Maintenance'}</button>}<button className="table-action danger" onClick={() => retireCar(car)}>Retire</button></div></td>}</tr>)}</tbody></table></div> : <EmptyState title="No cars match these filters" detail="Clear a filter or add a vehicle to begin building your fleet." />}
    </div>
  );
}

function FleetMapExtent({ cars }) {
  const map = useMap();
  useEffect(() => {
    const points = cars
      .filter((car) => car.latitude !== null && car.longitude !== null)
      .map((car) => [Number(car.latitude), Number(car.longitude)]);
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 13);
    else map.fitBounds(L.latLngBounds(points), { padding: [35, 35], maxZoom: 13 });
  }, [cars, map]);
  return null;
}

function TrackingPage() {
  const [cars, setCars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await api('/api/tracking/live');
        if (active) { setCars(result.cars); setError(''); }
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally { if (active) setLoading(false); }
    }
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  const positionedCars = cars.filter((car) => car.latitude !== null && car.longitude !== null);
  const trackedCars = cars.filter((car) => car.traccar_device_id !== null);
  const overLimitCars = cars.filter((car) => car.over_daily_limit);
  return <div className="page-stack animate-rise tracking-page">
    <div className="page-heading"><div><p className="eyebrow-light">FLEET OPERATIONS</p><h2 className="display text-[34px]">Live tracking</h2><p className="mt-1 text-sm text-[#758176]">Locations refresh automatically. Mileage is measured over the previous 24 hours.</p></div><span className="tracking-refresh"><span className="online-dot" />{loading ? 'Connecting' : 'Auto-refresh · 15 sec'}</span></div>
    {error && <p className="alert-error" role="alert">{error}</p>}
    <div className="tracking-stats"><div><span>Fleet vehicles</span><strong>{cars.length}</strong></div><div><span>Trackers linked</span><strong>{trackedCars.length}</strong></div><div className={overLimitCars.length ? 'over-limit' : ''}><span>Over 300 km / 24h</span><strong>{overLimitCars.length}</strong></div></div>
    {positionedCars.length ? <div className="tracking-map-wrap"><MapContainer center={[20, 78]} zoom={5} scrollWheelZoom className="tracking-map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <FleetMapExtent cars={positionedCars} />
      {positionedCars.map((car) => <CircleMarker key={car.id} center={[Number(car.latitude), Number(car.longitude)]} radius={9} pathOptions={{ color: car.over_daily_limit ? '#b54e3f' : '#176b6b', fillColor: car.over_daily_limit ? '#c55c4a' : '#218786', fillOpacity: 0.9, weight: 2 }}>
        <Popup><div className="tracking-popup"><strong>{car.brand} {car.model}</strong><span>{car.registration_number}</span><span>{Number(car.distance_last_24_hours_km).toFixed(1)} km in the last 24 hours</span><span>{car.address || `${Number(car.latitude).toFixed(5)}, ${Number(car.longitude).toFixed(5)}`}</span><a href={`https://www.openstreetmap.org/?mlat=${car.latitude}&mlon=${car.longitude}#map=15/${car.latitude}/${car.longitude}`} target="_blank" rel="noreferrer">Open map</a></div></Popup>
      </CircleMarker>)}
    </MapContainer></div> : <div className="tracking-empty"><MapPinned size={25} /><div><h3>{trackedCars.length ? 'Waiting for tracker positions' : 'Connect a tracker to each car'}</h3><p>{trackedCars.length ? 'Traccar has not received a valid location for the linked devices yet.' : 'Edit a vehicle and enter its Traccar device ID after installing and registering its GPS tracker.'}</p></div></div>}
    {overLimitCars.length > 0 && <section className="tracking-alerts"><div className="panel-heading"><div><h3>Daily distance alerts</h3><p>Rolling 24-hour distance exceeded 300 km</p></div><span className="alert-count">{overLimitCars.length}</span></div>{overLimitCars.map((car) => <div className="tracking-alert-row" key={car.id}><span className="alert-mark"><Activity size={17} /></span><div className="min-w-0 flex-1"><strong>{car.brand} {car.model} · {car.registration_number}</strong><p>{Number(car.distance_last_24_hours_km).toFixed(1)} km travelled in the last 24 hours</p></div><span className="status-pill maintenance">{car.mileage_alert_call_status ?? 'Alert recorded'}</span></div>)}</section>}
    <section className="tracking-table-section"><div className="panel-heading"><div><h3>Vehicle signals</h3><p>Last received location and rolling mileage</p></div></div><div className="table-wrap"><table className="data-table"><thead><tr><th>Vehicle</th><th>Location</th><th>Speed</th><th>Distance / 24h</th><th>Last signal</th><th>Alert</th></tr></thead><tbody>{cars.map((car) => <tr key={car.id}><td><strong>{car.brand} {car.model}</strong><p className="mt-1 text-xs text-[#839084]">{car.registration_number}</p></td><td>{car.address || (car.latitude !== null ? `${Number(car.latitude).toFixed(4)}, ${Number(car.longitude).toFixed(4)}` : 'No signal')}</td><td>{car.speed_kph == null ? '—' : `${Number(car.speed_kph).toFixed(0)} km/h`}</td><td><span className={car.over_daily_limit ? 'distance-value over' : 'distance-value'}>{Number(car.distance_last_24_hours_km).toFixed(1)} / 300 km</span></td><td>{car.last_fix_time ? dateTime(car.last_fix_time) : 'No signal'}</td><td>{car.mileage_alert_call_status ? <span className={`status-pill ${car.mileage_alert_call_status === 'sent' ? 'available' : 'maintenance'}`}>{car.mileage_alert_call_status}</span> : '—'}</td></tr>)}</tbody></table></div></section>
  </div>;
}

function AccountsPage({ accounts, onRefresh, notify }) {
  const [search, setSearch] = useState('');
  const filteredAccounts = accounts.filter((account) => `${account.email} ${account.phone ?? ''}`.toLowerCase().includes(search.toLowerCase()));

  async function toggleAccess(account) {
    const action = account.is_active ? 'disable' : 'enable';
    if (!window.confirm(`${action === 'disable' ? 'Disable' : 'Enable'} customer account ${account.email}?`)) return;
    try {
      await api(`/api/accounts/${account.id}/access`, { method: 'PATCH', body: JSON.stringify({ is_active: !account.is_active }) });
      notify(`Customer account ${action}d.`);
      onRefresh();
    } catch (error) { notify(error.message, true); }
  }

  return <div className="page-stack animate-rise">
    <div className="page-heading"><div><p className="eyebrow-light">CUSTOMER DIRECTORY</p><h2 className="display text-[34px]">Accounts</h2><p className="mt-1 text-sm text-[#758176]">{accounts.length} customer account{accounts.length === 1 ? '' : 's'} connected to bookings</p></div></div>
    <section className="surface-panel filter-bar account-filter"><label className="search-field"><Search size={16} /><input placeholder="Search email or phone" value={search} onChange={(event) => setSearch(event.target.value)} /></label></section>
    {filteredAccounts.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Customer</th><th>Bookings</th><th>Call consent</th><th>Account created</th><th>Access</th><th>Actions</th></tr></thead><tbody>{filteredAccounts.map((account) => <tr key={account.id}><td><strong>{account.email}</strong><p className="mt-1 text-xs text-[#839084]">{account.phone || 'No phone on file'}</p></td><td>{account.booking_count}<p className="mt-1 text-xs text-[#839084]">{account.active_booking_count} active</p></td><td><span className={`status-pill ${account.mileage_alert_consent ? 'available' : 'retired'}`}>{account.mileage_alert_consent ? 'Opted in' : 'No consent'}</span></td><td>{shortDate(account.created_at)}</td><td><span className={`status-pill ${account.is_active ? 'available' : 'retired'}`}>{account.is_active ? 'Active' : 'Disabled'}</span></td><td><button className={`table-action ${account.is_active ? 'danger' : ''}`} onClick={() => toggleAccess(account)}>{account.is_active ? 'Disable access' : 'Restore access'}</button></td></tr>)}</tbody></table></div> : <EmptyState title={search ? 'No accounts match your search' : 'No customer accounts yet'} detail={search ? 'Try another email address or phone number.' : 'Customer accounts will appear here after registration.'} />}
  </div>;
}

function CarForm({ car, busy, onSubmit, onCancel }) {
  const fields = [
    ['registration_number', 'Registration', 'text'], ['brand', 'Brand', 'text'], ['model', 'Model', 'text'],
    ['traccar_device_id', 'Traccar device ID', 'number'],
    ['condition_status', 'Vehicle condition', 'select'], ['condition_notes', 'Condition notes', 'textarea'],
    ['year', 'Year', 'number'], ['vehicle_type', 'Type', 'text'], ['seats', 'Seats', 'number'],
    ['fuel_type', 'Fuel', 'text'], ['transmission', 'Transmission', 'text'], ['photo_url', 'Photo URL', 'url'],
    ['odometer_km', 'Odometer km', 'number'], ['insurance_due_date', 'Insurance due', 'date'],
    ['service_due_date', 'Service due', 'date'], ['daily_rate_without_driver', 'Daily · self drive (₹)', 'number'],
    ['daily_rate_with_driver', 'Daily · with driver (₹)', 'number'],
  ];
  return <form className="surface-panel editor-panel" onSubmit={onSubmit}><div className="panel-heading"><div><h3>{car ? 'Edit vehicle' : 'Add vehicle'}</h3><p>Vehicle identity, condition, safety dates, and daily rates</p></div><button type="button" className="icon-close" aria-label="Close" onClick={onCancel}><X size={17} /></button></div><div className="field-grid">{fields.map(([name, label, type]) => <label key={name} className="field-label">{label}{type === 'select' ? <select className="field-input" name={name} defaultValue={car?.[name] ?? 'good'}><option value="good">Good</option><option value="fair">Fair</option><option value="needs_repair">Needs repair</option></select> : type === 'textarea' ? <textarea className="field-input condition-textarea" name={name} defaultValue={car?.[name] ?? ''} maxLength="1000" placeholder="Describe visible damage, wear, or inspection notes" /> : <input className="field-input" name={name} type={type} min={type === 'number' ? 0 : undefined} step={name.includes('rate') ? '0.01' : undefined} defaultValue={car?.[name] ?? ''} required={!['traccar_device_id', 'photo_url', 'insurance_due_date', 'service_due_date', 'odometer_km', 'condition_notes'].includes(name)} />}</label>)}</div><div className="mt-4 flex justify-end gap-2"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : car ? 'Save changes' : 'Add car'}</button></div></form>;
}

function PriceBreakdown({ price }) {
  if (!price) return null;
  return <div className="price-breakdown"><div><span>{price.days} rental day{price.days === 1 ? '' : 's'} × {money(price.dailyRate)}</span><strong>{money(price.rentalSubtotal)}</strong></div>{price.driverFee > 0 && <div><span>Driver charge</span><strong>{money(price.driverFee)}</strong></div>}<div><span>Tax</span><strong>{money(price.taxAmount)}</strong></div><div><span>Refundable deposit</span><strong>{money(price.depositAmount)}</strong></div><div className="price-total"><span>Total due</span><strong>{money(price.totalDue)}</strong></div></div>;
}

function CustomerCars({ cars, user, onRefresh, onBooked, notify, assistantDraft, clearAssistantDraft }) {
  const [selected, setSelected] = useState(null);
  const [startDate, setStartDate] = useState(assistantDraft?.start_at?.slice(0, 10) ?? dateInput(1));
  const [startTime, setStartTime] = useState(assistantDraft?.start_at?.slice(11, 16) ?? '09:00');
  const [endDate, setEndDate] = useState(assistantDraft?.end_at?.slice(0, 10) ?? dateInput(2));
  const [endTime, setEndTime] = useState(assistantDraft?.end_at?.slice(11, 16) ?? '09:00');
  const [pickup, setPickup] = useState(assistantDraft?.pickup_location ?? '');
  const [dropoff, setDropoff] = useState(assistantDraft?.destination ?? '');
  const [driver, setDriver] = useState(assistantDraft?.driver_preference ?? 'self_drive');
  const [passengers, setPassengers] = useState(assistantDraft?.passenger_count ?? 2);
  const [licenceName, setLicenceName] = useState('');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [licenceExpiry, setLicenceExpiry] = useState('');
  const [customerPhone, setCustomerPhone] = useState(user.phone ?? '');
  const [mileageAlertConsent, setMileageAlertConsent] = useState(user.mileage_alert_consent ?? false);
  const [filters, setFilters] = useState({ search: '', type: '', seats: '', fuel: '', max_price: '' });
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState(null);

  useEffect(() => {
    if (!selected) return;
    const start = new Date(`${startDate}T${startTime}:00`);
    const end = new Date(`${endDate}T${endTime}:00`);
    if (end <= start) { setPrice(null); return; }
    const days = Math.max(1, Math.ceil((end - start) / 86_400_000));
    const dailyRate = Number(selected.daily_rate_without_driver);
    const driverFee = driver === 'with_driver' ? Math.max(0, Number(selected.daily_rate_with_driver) - dailyRate) * days : 0;
    const rentalSubtotal = dailyRate * days;
    const taxable = rentalSubtotal + driverFee;
    setPrice({ days, dailyRate, rentalSubtotal, driverFee, taxAmount: taxable * 0.18, depositAmount: taxable * 0.2, totalDue: taxable * 1.38 });
  }, [selected, startDate, startTime, endDate, endTime, driver]);

  useEffect(() => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    params.set('start_at', new Date(`${startDate}T${startTime}:00`).toISOString());
    params.set('end_at', new Date(`${endDate}T${endTime}:00`).toISOString());
    const timer = setTimeout(() => { onRefresh(`/api/cars?${params}`); }, 250);
    return () => clearTimeout(timer);
  }, [filters, startDate, startTime, endDate, endTime]);

  async function book(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/api/bookings', { method: 'POST', body: JSON.stringify({
        car_id: selected.id,
        start_at: new Date(`${startDate}T${startTime}:00`).toISOString(),
        end_at: new Date(`${endDate}T${endTime}:00`).toISOString(),
        pickup_location: pickup,
        dropoff_location: dropoff,
        driver_preference: driver,
        passenger_count: Number(passengers),
        customer_phone: customerPhone || undefined,
        mileage_alert_consent: mileageAlertConsent,
        stated_reason: assistantDraft?.purpose ?? undefined,
        ...(driver === 'self_drive' ? { licence_name: licenceName, licence_number: licenceNumber, licence_expiry: licenceExpiry } : {}),
      }) });
      notify('Booking requested. We will confirm it shortly.');
      setSelected(null); setPrice(null); clearAssistantDraft(); onBooked();
    } catch (error) { notify(error.message, true); }
    finally { setBusy(false); }
  }

  return <div className="page-stack animate-rise">
    <div className="page-heading"><div><p className="eyebrow-light">PICK YOUR RIDE</p><h2 className="display text-[34px]">Find a car.</h2><p className="mt-1 text-sm text-[#758176]">Availability and pricing are checked against your dates.</p></div></div>
    <section className="surface-panel search-booking">
      <div className="booking-filter-grid"><label className="field-label">Pickup date<input className="field-input" type="date" value={startDate} min={TODAY} onChange={(event) => setStartDate(event.target.value)} /></label><label className="field-label">Time<input className="field-input" type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} /></label><label className="field-label">Return date<input className="field-input" type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} /></label><label className="field-label">Time<input className="field-input" type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} /></label></div>
      <div className="booking-filter-grid secondary-filters"><label className="search-field"><Search size={16} /><input placeholder="Search car, brand or model" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} /></label><select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}><option value="">Any type</option><option>Sedan</option><option>SUV</option><option>Hatchback</option><option>Van</option></select><select value={filters.seats} onChange={(event) => setFilters({ ...filters, seats: event.target.value })}><option value="">Any seats</option><option value="4">4+</option><option value="5">5+</option><option value="7">7+</option></select><select value={filters.fuel} onChange={(event) => setFilters({ ...filters, fuel: event.target.value })}><option value="">Any fuel</option><option>Petrol</option><option>Diesel</option><option>Electric</option><option>Hybrid</option></select><label className="field-label price-filter">Max ₹ / day<input className="field-input" type="number" min="0" value={filters.max_price} onChange={(event) => setFilters({ ...filters, max_price: event.target.value })} placeholder="No limit" /></label></div>
    </section>
    {cars.length ? <div className="car-grid">{cars.map((car) => <article key={car.id} className="car-card">
      <div className="car-visual"><CarPhoto car={car} imageClassName="car-visual-photo" showSource /><span>{car.vehicle_type}</span></div>
      <div className="p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{car.brand} {car.model}</h3><p className="mt-1 text-xs text-[#829084]">{car.year} · {car.registration_number}</p></div><span className="status-pill available">Available</span></div>
        <div className="mt-4 flex gap-4 text-xs text-[#68766b]"><span>{car.seats} seats</span><span>{car.fuel_type}</span><span>{car.transmission}</span></div>
        <div className="mt-4 border-t border-[#e4e9e2] pt-3"><p className="text-xs text-[#849084]">FROM</p><p className="mt-0.5 font-semibold">{money(car.daily_rate_without_driver)} <span className="font-normal text-[#849084]">/ day</span></p></div>
        <button className="primary-button mt-4 w-full justify-center" onClick={() => { setSelected(car); clearAssistantDraft(false); }}>Choose car <ArrowRight size={16} /></button>
      </div>
    </article>)}</div> : <EmptyState title="No available cars for these dates" detail="Try different dates or adjust the vehicle filters." />}
    {selected && <div className="modal-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}><section className="booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title"><div className="panel-heading"><div><p className="eyebrow-light">BOOKING REQUEST</p><h2 id="booking-title" className="display text-3xl">{selected.brand} {selected.model}</h2></div><button className="icon-close" onClick={() => setSelected(null)} aria-label="Close booking"><X size={18} /></button></div>
      <form onSubmit={book} className="mt-5 space-y-4"><div className="field-grid"><label className="field-label">Pickup location<input className="field-input" value={pickup} onChange={(event) => setPickup(event.target.value)} required /></label><label className="field-label">Drop location<input className="field-input" value={dropoff} onChange={(event) => setDropoff(event.target.value)} required /></label><label className="field-label">Passengers<input className="field-input" type="number" min="1" max={selected.seats} value={passengers} onChange={(event) => setPassengers(event.target.value)} required /></label><label className="field-label">Drive option<select className="field-input" value={driver} onChange={(event) => setDriver(event.target.value)}><option value="self_drive">Self-drive</option><option value="with_driver">With driver</option></select></label></div>
        {driver === 'self_drive' && <div className="field-grid"><label className="field-label">Licence holder<input className="field-input" value={licenceName} onChange={(event) => setLicenceName(event.target.value)} required /></label><label className="field-label">Licence number<input className="field-input" value={licenceNumber} onChange={(event) => setLicenceNumber(event.target.value)} required /></label><label className="field-label">Licence expiry<input className="field-input" type="date" min={endDate} value={licenceExpiry} onChange={(event) => setLicenceExpiry(event.target.value)} required /></label></div>}
        <div className="mileage-consent-box"><p className="tracking-disclosure">Vehicles may be GPS-tracked for fleet safety and to monitor rental mileage.</p><label className="field-label">Customer phone for trip alerts<input className="field-input" type="tel" autoComplete="tel" pattern="[+][1-9][0-9]{7,14}" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="+91 98765 43210" required={mileageAlertConsent} /></label><label className="consent-label"><input type="checkbox" checked={mileageAlertConsent} onChange={(event) => setMileageAlertConsent(event.target.checked)} /><span>Call me if this car exceeds 300 km in a rolling 24-hour period. One alert call per rental.</span></label></div>
        <PriceBreakdown price={price} />
        <div className="flex justify-end gap-2"><button className="secondary-button" type="button" onClick={() => setSelected(null)}>Cancel</button><button className="primary-button" disabled={busy || !price}>{busy ? 'Sending…' : 'Request booking'}<ArrowRight size={16} /></button></div>
      </form></section></div>}
  </div>;
}

function AdminBookingDirectory({ bookings }) {
  const [driverFilter, setDriverFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const visibleBookings = bookings.filter((booking) => (!driverFilter || booking.driver_preference === driverFilter)
    && (!statusFilter || booking.status === statusFilter)
    && `${booking.brand} ${booking.model} ${booking.registration_number} ${booking.customer_email}`.toLowerCase().includes(search.toLowerCase()));

  return <section className="booking-register">
    <div className="register-heading"><div><h3>Rental register</h3><p>Customer, vehicle, rental mode, and booking status</p></div><strong>{visibleBookings.length} shown</strong></div>
    <div className="filter-bar register-filters"><label className="search-field"><Search size={16} /><input placeholder="Search customer or vehicle" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select value={driverFilter} onChange={(event) => setDriverFilter(event.target.value)}><option value="">All rental modes</option><option value="self_drive">Self-drive</option><option value="with_driver">With driver</option></select><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All booking statuses</option>{['requested', 'confirmed', 'picked_up', 'returned', 'closed', 'cancelled'].map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}</select></div>
    {visibleBookings.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Customer</th><th>Vehicle</th><th>Rental period</th><th>Rental mode</th><th>Status</th><th>Total</th></tr></thead><tbody>{visibleBookings.map((booking) => <tr key={booking.id}><td><strong>{booking.customer_email}</strong><p className="mt-1 text-xs text-[#839084]">{booking.customer_phone || 'No phone on file'}</p></td><td><strong>{booking.brand} {booking.model}</strong><p className="mt-1 text-xs text-[#839084]">{booking.registration_number}</p></td><td>{shortDate(booking.start_at)}<p className="mt-1 text-xs text-[#839084]">to {shortDate(booking.end_at)}</p></td><td><span className={`status-pill ${booking.driver_preference === 'with_driver' ? 'picked_up' : 'available'}`}>{booking.driver_preference === 'with_driver' ? 'With driver' : 'Self-drive'}</span>{booking.driver_name && <p className="mt-1 text-xs text-[#839084]">{booking.driver_name}</p>}</td><td><span className={`status-pill ${booking.status}`}>{formatStatus(booking.status)}</span></td><td>{money(booking.total_due)}</td></tr>)}</tbody></table></div> : <EmptyState title="No rentals match these filters" detail="Adjust the search or rental filters to see bookings." />}
  </section>;
}

function BookingsPage({ bookings, user, onRefresh, notify }) {
  const [expanded, setExpanded] = useState(null);
  const [updates, setUpdates] = useState({});
  const staff = user.role !== 'customer';
  const options = { requested: ['confirmed', 'cancelled'], confirmed: ['picked_up', 'cancelled'], picked_up: ['returned'], returned: ['closed'] };
  async function transition(booking, status) {
    const detail = updates[booking.id] ?? {};
    const body = { status };
    if (status === 'picked_up') body.pickup_odometer_km = Number(detail.pickup_odometer_km);
    if (status === 'returned') Object.assign(body, { return_odometer_km: Number(detail.return_odometer_km), return_fuel_level: Number(detail.return_fuel_level), return_damage_notes: detail.return_damage_notes ?? '', late_fee: Number(detail.late_fee ?? 0), damage_fee: Number(detail.damage_fee ?? 0), deposit_refund: Number(detail.deposit_refund ?? booking.deposit_amount) });
    try { await api(`/api/bookings/${booking.id}/status`, { method: 'PATCH', body: JSON.stringify(body) }); notify(`Booking moved to ${formatStatus(status)}.`); setExpanded(null); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  async function verifyLicence(booking, verified) {
    try { await api(`/api/bookings/${booking.id}/licence`, { method: 'PATCH', body: JSON.stringify({ verified }) }); notify(verified ? 'Licence verified.' : 'Licence verification removed.'); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  return <div className="page-stack animate-rise"><div className="page-heading"><div><p className="eyebrow-light">RESERVATIONS</p><h2 className="display text-[34px]">{staff ? 'Bookings' : 'My bookings'}</h2><p className="mt-1 text-sm text-[#758176]">{bookings.length} booking{bookings.length === 1 ? '' : 's'} on file</p></div></div>
    {staff && <AdminBookingDirectory bookings={bookings} />}
    {bookings.length ? <div className="booking-list">{bookings.map((booking) => <article className="surface-panel booking-row" key={booking.id}><div className="booking-row-main"><span className="booking-car-icon"><CarFront size={22} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{booking.brand} {booking.model}</h3><span className={`status-pill ${booking.status}`}>{formatStatus(booking.status)}</span><span className="text-xs text-[#829084]">{booking.registration_number}</span></div><p className="mt-1 text-sm text-[#68766b]">{dateTime(booking.start_at)} → {dateTime(booking.end_at)}</p><p className="mt-1 text-xs text-[#849084]">{booking.pickup_location} to {booking.dropoff_location} · {formatStatus(booking.driver_preference)}</p></div><div className="text-right"><p className="font-semibold">{money(booking.total_due)}</p><p className="mt-1 text-xs text-[#829084]">{booking.passenger_count} passengers</p></div></div>
      {booking.driver_preference === 'self_drive' && staff && <div className="license-row"><div><p className="text-xs font-semibold uppercase tracking-wide text-[#879287]">Driving licence</p><p className="mt-1 text-sm">{booking.licence_name ?? 'Not provided'} · {booking.licence_number ?? 'No number'} · expires {shortDate(booking.licence_expiry)}</p></div>{booking.licence_number && <button className={`secondary-button ${booking.licence_verified_at ? 'verified' : ''}`} onClick={() => verifyLicence(booking, !booking.licence_verified_at)}>{booking.licence_verified_at ? <Check size={15} /> : <ShieldCheck size={15} />}{booking.licence_verified_at ? 'Verified' : 'Verify licence'}</button>}</div>}
      {staff && options[booking.status]?.length > 0 && <div className="booking-actions"><button className="text-link" onClick={() => setExpanded(expanded === booking.id ? null : booking.id)}><ChevronDown size={15} /> Manage booking</button>{expanded === booking.id && <div className="manage-booking"><div className="field-grid">{booking.status === 'confirmed' && <label className="field-label">Pickup odometer<input className="field-input" type="number" min="0" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], pickup_odometer_km: event.target.value } })} /></label>}{booking.status === 'picked_up' && <><label className="field-label">Return odometer<input className="field-input" type="number" min="0" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], return_odometer_km: event.target.value } })} /></label><label className="field-label">Fuel level (%)<input className="field-input" type="number" min="0" max="100" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], return_fuel_level: event.target.value } })} /></label><label className="field-label">Late fee (₹)<input className="field-input" type="number" min="0" step="0.01" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], late_fee: event.target.value } })} /></label><label className="field-label">Damage fee (₹)<input className="field-input" type="number" min="0" step="0.01" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], damage_fee: event.target.value } })} /></label><label className="field-label">Deposit refund (₹)<input className="field-input" type="number" min="0" step="0.01" defaultValue={booking.deposit_amount} onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], deposit_refund: event.target.value } })} /></label><label className="field-label">Damage notes<input className="field-input" onChange={(event) => setUpdates({ ...updates, [booking.id]: { ...updates[booking.id], return_damage_notes: event.target.value } })} /></label></>}</div><div className="mt-3 flex flex-wrap gap-2">{options[booking.status].map((status) => <button key={status} className={status === 'cancelled' ? 'secondary-button danger-outline' : 'primary-button'} onClick={() => transition(booking, status)}>{formatStatus(status)}</button>)}</div></div>}</div>}
    </article>)}</div> : <EmptyState title="No bookings yet" detail={user.role === 'customer' ? 'Browse available cars to make your first booking.' : 'New customer requests will appear here.'} />}
  </div>;
}

function EmployeesPage({ employees, onRefresh, notify }) {
  const [showForm, setShowForm] = useState(false);
  const [selected, setSelected] = useState('');
  const [showAdjust, setShowAdjust] = useState(false);
  async function createEmployee(event) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); data.monthly_salary = Number(data.monthly_salary);
    for (const key of ['licence_number', 'licence_expiry', 'email', 'password']) if (!data[key]) delete data[key];
    try { await api('/api/employees', { method: 'POST', body: JSON.stringify(data) }); notify('Employee added.'); setShowForm(false); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  async function markPresent(id) {
    try { await api(`/api/employees/${id}/attendance`, { method: 'POST', body: JSON.stringify({ attendance_date: TODAY, status: 'present' }) }); notify('Attendance recorded.'); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  async function toggleAvailability(employee) {
    try {
      await api(`/api/employees/${employee.id}`, { method: 'PATCH', body: JSON.stringify({ is_available: !employee.is_available }) });
      notify(`${employee.full_name} marked ${employee.is_available ? 'unavailable' : 'available'}.`);
      onRefresh();
    } catch (error) { notify(error.message, true); }
  }
  async function addAdjustment(event) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); data.amount = Number(data.amount);
    try { await api(`/api/employees/${selected}/adjustments`, { method: 'POST', body: JSON.stringify({ ...data, adjustment_date: TODAY }) }); notify('Salary adjustment added.'); setShowAdjust(false); }
    catch (error) { notify(error.message, true); }
  }
  async function paySalary(employee) {
    if (!window.confirm(`Record salary payment of ${money(employee.monthly_salary)} for ${employee.full_name}?`)) return;
    const monthStart = new Date(); monthStart.setDate(1);
    const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
    try { await api(`/api/employees/${employee.id}/payments`, { method: 'POST', body: JSON.stringify({ period_start: monthStart.toISOString().slice(0, 10), period_end: monthEnd.toISOString().slice(0, 10), paid_on: TODAY }) }); notify('Salary paid and expense recorded.'); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  return <div className="page-stack animate-rise"><div className="page-heading"><div><p className="eyebrow-light">PEOPLE & PAYROLL</p><h2 className="display text-[34px]">Employees</h2><p className="mt-1 text-sm text-[#758176]">Private owner view · attendance and salary records</p></div><div className="flex gap-2"><button className="secondary-button" onClick={() => setShowAdjust(!showAdjust)}><BadgeIndianRupee size={16} /> Adjustment</button><button className="primary-button" onClick={() => setShowForm(!showForm)}><Plus size={16} /> Add employee</button></div></div>
    {showForm && <form className="surface-panel editor-panel" onSubmit={createEmployee}><div className="panel-heading"><div><h3>New employee</h3><p>Optionally create a staff login account</p></div><button type="button" className="icon-close" aria-label="Close" onClick={() => setShowForm(false)}><X size={16} /></button></div><div className="field-grid"><label className="field-label">Full name<input className="field-input" name="full_name" required /></label><label className="field-label">Role / title<input className="field-input" name="job_title" placeholder="Driver, mechanic…" required /></label><label className="field-label">Phone<input className="field-input" name="phone" required /></label><label className="field-label">Joining date<input className="field-input" name="joining_date" type="date" required /></label><label className="field-label">Monthly salary (₹)<input className="field-input" name="monthly_salary" type="number" min="0" step="0.01" required /></label><label className="field-label">Licence number<input className="field-input" name="licence_number" /></label><label className="field-label">Licence expiry<input className="field-input" name="licence_expiry" type="date" /></label><label className="field-label">Staff login email<input className="field-input" name="email" type="email" /></label><label className="field-label">Initial password (12+ chars)<input className="field-input" name="password" type="password" minLength="12" /></label></div><div className="mt-4 flex justify-end"><button className="primary-button">Save employee</button></div></form>}
    {showAdjust && <form className="surface-panel editor-panel" onSubmit={addAdjustment}><div className="panel-heading"><div><h3>Advance or deduction</h3><p>Applied to the chosen employee's pay period</p></div><button type="button" className="icon-close" aria-label="Close" onClick={() => setShowAdjust(false)}><X size={16} /></button></div><div className="field-grid"><label className="field-label">Employee<select className="field-input" value={selected} onChange={(event) => setSelected(event.target.value)} required><option value="">Choose employee</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name}</option>)}</select></label><label className="field-label">Type<select className="field-input" name="kind"><option value="advance">Advance</option><option value="deduction">Deduction</option></select></label><label className="field-label">Amount (₹)<input className="field-input" name="amount" type="number" min="0.01" step="0.01" required /></label><label className="field-label">Note<input className="field-input" name="note" required /></label></div><div className="mt-4 flex justify-end"><button className="primary-button" disabled={!selected}>Save adjustment</button></div></form>}
    {employees.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Employee</th><th>Role / contact</th><th>Driver licence</th><th>Attendance this month</th><th>Monthly salary</th><th>Actions</th></tr></thead><tbody>{employees.map((employee) => <tr key={employee.id}><td><p className="font-semibold">{employee.full_name}</p><p className="mt-1 text-xs text-[#849084]">Joined {shortDate(employee.joining_date)}</p></td><td><p>{employee.job_title}</p><p className="mt-1 text-xs text-[#849084]">{employee.phone}{employee.email ? ` · ${employee.email}` : ''}</p>{employee.job_title.toLowerCase().includes('driver') && <span className={`status-pill ${employee.is_available ? 'available' : 'maintenance'}`}>{employee.is_available ? 'Available' : 'Unavailable'}</span>}</td><td><p className="text-sm">{employee.licence_number ?? '—'}</p><p className="mt-1 text-xs text-[#849084]">{shortDate(employee.licence_expiry)}</p></td><td><p>{employee.present_days} present · {employee.absent_days} absent</p><button className="text-link mt-1" onClick={() => markPresent(employee.id)}><Check size={13} /> Mark present today</button></td><td className="font-semibold">{money(employee.monthly_salary)}</td><td><button className="table-action" onClick={() => paySalary(employee)}>Record pay</button>{employee.job_title.toLowerCase().includes('driver') && <button className="table-action" onClick={() => toggleAvailability(employee)}>{employee.is_available ? 'Set unavailable' : 'Set available'}</button>}</td></tr>)}</tbody></table></div> : <EmptyState title="No employees yet" detail="Add drivers and garage staff to manage attendance and payroll." />}
  </div>;
}

function ExpensesPage({ expenses, onRefresh, notify }) {
  const [showForm, setShowForm] = useState(false);
  async function createExpense(event) {
    event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); data.amount = Number(data.amount); if (!data.car_id) delete data.car_id;
    try { await api('/api/expenses', { method: 'POST', body: JSON.stringify(data) }); notify('Expense saved.'); setShowForm(false); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  async function uploadReceipt(expense, file) {
    if (!file) return;
    try { await api(`/api/expenses/${expense.id}/receipt`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file }); notify('Receipt uploaded.'); onRefresh(); }
    catch (error) { notify(error.message, true); }
  }
  return <div className="page-stack animate-rise"><div className="page-heading"><div><p className="eyebrow-light">COST TRACKING</p><h2 className="display text-[34px]">Expenses</h2><p className="mt-1 text-sm text-[#758176]">Operational costs and receipts · private owner view</p></div><button className="primary-button" onClick={() => setShowForm(!showForm)}><Plus size={16} /> Add expense</button></div>
    {showForm && <form className="surface-panel editor-panel" onSubmit={createExpense}><div className="panel-heading"><div><h3>New expense</h3><p>Record a cost for the selected date</p></div><button type="button" className="icon-close" aria-label="Close" onClick={() => setShowForm(false)}><X size={16} /></button></div><div className="field-grid"><label className="field-label">Date<input className="field-input" name="expense_date" type="date" defaultValue={TODAY} required /></label><label className="field-label">Amount (₹)<input className="field-input" name="amount" type="number" min="0.01" step="0.01" required /></label><label className="field-label">Category<select className="field-input" name="category" required>{['fuel', 'maintenance', 'repairs', 'insurance', 'road_tax', 'rent', 'utilities', 'salaries', 'marketing', 'other'].map((value) => <option key={value} value={value}>{formatStatus(value)}</option>)}</select></label><label className="field-label">Note<input className="field-input" name="note" required /></label><label className="field-label">Linked car (optional)<input className="field-input" name="car_id" placeholder="Car ID" /></label></div><div className="mt-4 flex justify-end"><button className="primary-button">Save expense</button></div></form>}
    {expenses.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Expense</th><th>Category</th><th>Linked vehicle</th><th>Receipt</th><th>Amount</th></tr></thead><tbody>{expenses.map((expense) => <tr key={expense.id}><td>{shortDate(expense.expense_date)}</td><td><p className="font-medium">{expense.note}</p></td><td><span className="category-pill">{formatStatus(expense.category)}</span></td><td>{expense.registration_number ?? 'Garage-wide'}</td><td>{expense.receipt_url ? <a className="table-action" href={`${API_URL}/api/expenses/${expense.id}/receipt`} target="_blank" rel="noreferrer"><FileText size={14} /> Open</a> : <label className="table-action cursor-pointer"><ArrowDownToLine size={14} /> Upload<input type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" onChange={(event) => uploadReceipt(expense, event.target.files?.[0])} /></label>}</td><td className="font-semibold">{money(expense.amount)}</td></tr>)}</tbody></table></div> : <EmptyState title="No expenses recorded" detail="Add fuel, service, rent, salary, and other garage costs here." />}
  </div>;
}

function ReportsPage({ summary, reportCars, period, setPeriod }) {
  return <div className="page-stack animate-rise print-area"><div className="page-heading"><div><p className="eyebrow-light">BUSINESS PERFORMANCE</p><h2 className="display text-[34px]">Reports</h2><p className="mt-1 text-sm text-[#758176]">Deposits are excluded from income; paid salaries are expenses.</p></div><div className="flex flex-wrap gap-2 print-hide"><a className="secondary-button" href={`${API_URL}/api/reports/export.csv?from=${period.from}&to=${period.to}`}><ArrowDownToLine size={16} /> Export CSV</a><button className="primary-button" onClick={() => window.print()}><FileText size={16} /> Export PDF</button></div></div>
    <section className="surface-panel report-filter"><label className="field-label">From<input className="field-input" type="date" value={period.from} onChange={(event) => setPeriod({ ...period, from: event.target.value })} /></label><label className="field-label">To<input className="field-input" type="date" value={period.to} onChange={(event) => setPeriod({ ...period, to: event.target.value })} /></label></section>
    {summary ? <><div className="stat-grid report-stats"><Stat label="Rental income" value={money(summary.breakdown?.rentalIncome)} icon={BadgeIndianRupee} /><Stat label="Driver charges" value={money(summary.breakdown?.driverIncome)} icon={Users} tone="blue" /><Stat label="Expenses" value={money(summary.expenses)} icon={CircleDollarSign} tone="orange" /><Stat label="Net profit" value={money(summary.netProfit)} icon={Activity} tone="lime" /></div><section className="surface-panel"><div className="panel-heading"><div><h3>Car performance</h3><p>Earnings, linked costs, and booking utilization by vehicle</p></div></div>{reportCars.length ? <div className="table-wrap"><table className="data-table"><thead><tr><th>Vehicle</th><th>Rental income</th><th>Driver / fees</th><th>Car costs</th><th>Net</th><th>Utilization</th></tr></thead><tbody>{reportCars.map((car) => <tr key={car.id}><td><p className="font-semibold">{car.brand} {car.model}</p><p className="mt-1 text-xs text-[#839084]">{car.registration_number}</p></td><td>{money(car.rental_income)}</td><td>{money(Number(car.driver_income) + Number(car.late_fees) + Number(car.damage_fees))}</td><td>{money(car.car_costs)}</td><td className="font-semibold">{money(car.net)}</td><td><p>{car.utilization_percent}%</p><p className="mt-1 text-xs text-[#839084]">{car.utilization_days} days</p></td></tr>)}</tbody></table></div> : <EmptyState title="No car activity in this range" detail="Completed bookings and linked expenses will show here." />}</section></> : <div className="surface-panel py-16 text-center text-sm text-[#879287]">Loading report…</div>}
  </div>;
}

function AssistantPage({ onConfirmed, notify, setAssistantDraft }) {
  const [messages, setMessages] = useState([{ role: 'assistant', text: 'Tell me about your trip. I can help find available cars and compare the total price.' }]);
  const [text, setText] = useState('');
  const [slots, setSlots] = useState({});
  const [suggestions, setSuggestions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [licence, setLicence] = useState({ name: '', number: '', expiry: '' });
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [busy, setBusy] = useState(false);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimeoutRef = useRef(null);

  useEffect(() => () => {
    window.clearTimeout(recordingTimeoutRef.current);
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    window.speechSynthesis?.cancel();
  }, []);

  function speakText(text) {
    if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new window.SpeechSynthesisUtterance(text));
  }

  function isBookingConfirmation(message) {
    const normalized = message.trim().toLowerCase().replace(/[.!?]+$/g, '');
    return ['yes', 'yeah', 'yep', 'confirm', 'confirm booking', 'book it', 'book this car', 'yes book it', 'yes confirm'].includes(normalized);
  }

  async function sendTurn(message = text) {
    const clean = message.trim();
    if (!clean || busy) return;
    if (selected && isBookingConfirmation(clean)) {
      setMessages((items) => [...items, { role: 'user', text: clean }]);
      setText(''); setTranscript('');
      await confirmBooking();
      return;
    }
    setMessages((items) => [...items, { role: 'user', text: clean }]);
    setText(''); setTranscript(''); setBusy(true); setSuggestions([]); setSelected(null);
    try {
      const result = await api('/api/assistant/turn', { method: 'POST', body: JSON.stringify({ message: clean, slots }) });
      const nextSlots = result.slots ?? slots;
      setSlots(nextSlots);
      if (result.stage === 'follow_up') {
        setMessages((items) => [...items, { role: 'assistant', text: result.question }]);
        speakText(result.question);
      } else {
        const cars = result.cars ?? [];
        const topMatch = cars[0] ?? null;
        setSuggestions(cars);
        setSelected(topMatch);
        if (topMatch) {
          setAssistantDraft(nextSlots);
          setMessages((items) => [...items, {
            role: 'assistant',
            text: `I selected the top match, ${topMatch.brand} ${topMatch.model}. Review the details below, then say “confirm booking” or tap the confirmation button to request it.`,
          }]);
          speakReadback(topMatch, nextSlots);
        } else {
          setMessages((items) => [...items, { role: 'assistant', text: result.message }]);
          speakText(result.message);
        }
      }
    } catch (error) {
      setMessages((items) => [...items, { role: 'assistant', text: error.message }]);
      speakText(error.message);
    } finally { setBusy(false); }
  }

  async function startVoice() {
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder !== 'function') {
      notify('Audio recording is not supported in this browser. You can type your request instead.', true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supportedTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = supportedTypes.find((type) => window.MediaRecorder.isTypeSupported(type));
      const recorder = mimeType ? new window.MediaRecorder(stream, { mimeType }) : new window.MediaRecorder(stream);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setTranscript('');
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => notify('Recording failed. Check your microphone and try again.', true);
      recorder.onstop = async () => {
        window.clearTimeout(recordingTimeoutRef.current);
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        setListening(false);
        const audio = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        audioChunksRef.current = [];
        if (!audio.size) {
          notify('No audio was recorded. Try again and speak after recording starts.', true);
          return;
        }
        setTranscribing(true);
        try {
          const result = await api('/api/assistant/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': audio.type },
            body: audio,
          });
          setTranscript(result.text);
          setText(result.text);
          await sendTurn(result.text);
        } catch (error) {
          notify(error.message, true);
        } finally { setTranscribing(false); }
      };
      recorder.start(250);
      setListening(true);
      recordingTimeoutRef.current = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 60_000);
    } catch (error) {
      const messages = {
        NotAllowedError: 'Microphone access is blocked. Allow microphone access for this site, then try again.',
        NotFoundError: 'No microphone was found. Connect or enable a microphone, then try again.',
        NotReadableError: 'The microphone is busy in another app. Close that app and try again.',
      };
      notify(messages[error.name] ?? 'Could not start microphone recording. Check browser and Windows microphone permissions.', true);
    }
  }

  function stopVoice() {
    if (mediaRecorderRef.current?.state === 'recording') mediaRecorderRef.current.stop();
  }

  function speakReadback(car, tripSlots = slots) {
    const readback = `Please review the booking. ${car.brand} ${car.model}, ${tripSlots.passenger_count} passengers, ${dateTime(tripSlots.start_at)} to ${dateTime(tripSlots.end_at)}, from ${tripSlots.pickup_location} to ${tripSlots.destination}, ${formatStatus(tripSlots.driver_preference)}. Total due ${Math.round(car.price.totalDue)} rupees including refundable deposit. Say confirm booking, or tap the confirmation button, to submit this request.`;
    speakText(readback);
  }

  async function confirmBooking() {
    if (!selected) return;
    setBusy(true);
    try {
      await api('/api/bookings', { method: 'POST', body: JSON.stringify({
        car_id: selected.id, start_at: slots.start_at, end_at: slots.end_at,
        pickup_location: slots.pickup_location, dropoff_location: slots.destination,
        driver_preference: slots.driver_preference, passenger_count: slots.passenger_count,
        stated_reason: slots.purpose,
        ...(slots.driver_preference === 'self_drive' ? {
          licence_name: licence.name,
          licence_number: licence.number,
          licence_expiry: licence.expiry,
        } : {}),
      }) });
      const confirmation = 'Your booking request is in. Staff will confirm it shortly.';
      setAssistantDraft(null); setMessages((items) => [...items, { role: 'assistant', text: confirmation }]);
      speakText(confirmation);
      setSuggestions([]); setSelected(null); onConfirmed();
    } catch (error) { notify(error.message, true); }
    finally { setBusy(false); }
  }

  return <div className="page-stack assistant-page animate-rise"><div className="page-heading"><div><p className="eyebrow-light">PLAN A JOURNEY</p><h2 className="display text-[34px]">Trip assistant</h2><p className="mt-1 text-sm text-[#758176]">Tell us what you need. We’ll check real availability and rates.</p></div><span className="assistant-badge"><Mic size={15} /> Voice + text</span></div>
    <div className="assistant-layout"><section className="surface-panel chat-panel"><div className="chat-header"><span className="assistant-mark"><Volume2 size={18} /></span><div><p className="font-semibold">Wayfare trip planner</p><p className="mt-0.5 text-xs text-[#879287]">Replies use current fleet and booking data</p></div><span className={`online-dot ${listening ? 'listening' : ''}`} /></div>
      <div className="transcript-list" aria-live="polite">{messages.map((item, index) => <div key={`${index}-${item.role}`} className={`chat-message ${item.role}`}>{item.text}</div>)}{busy && <div className="chat-message assistant">Checking the trip details…</div>}</div>
      {suggestions.length > 0 && <div className="suggestion-list">{suggestions.map((car) => <article key={car.id} className={`suggestion-card ${selected?.id === car.id ? 'chosen' : ''}`}><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{car.brand} {car.model}</p><p className="mt-1 text-xs text-[#829084]">{car.vehicle_type} · {car.seats} seats · {car.fuel_type}</p></div><strong>{money(car.price.totalDue)}</strong></div><p className="mt-3 text-sm leading-5 text-[#6e7c70]">{car.reason}</p><button className={selected?.id === car.id ? 'secondary-button mt-3' : 'table-action mt-3'} onClick={() => { setSelected(car); setAssistantDraft(slots); }}>{selected?.id === car.id ? <Check size={14} /> : <ArrowRight size={14} />}{selected?.id === car.id ? 'Selected' : 'Review this car'}</button></article>)}</div>}
      {selected && <div className="confirm-card"><p className="eyebrow-light">READ BACK & CONFIRM</p><p className="mt-2 text-sm leading-6">{selected.brand} {selected.model} · {slots.passenger_count} passengers<br />{dateTime(slots.start_at)} to {dateTime(slots.end_at)}<br />{slots.pickup_location} → {slots.destination} · {formatStatus(slots.driver_preference)}<br />Total due: <strong>{money(selected.price.totalDue)}</strong></p>{slots.driver_preference === 'self_drive' && <div className="field-grid"><label className="field-label">Licence holder<input className="field-input" value={licence.name} onChange={(event) => setLicence({ ...licence, name: event.target.value })} required /></label><label className="field-label">Licence number<input className="field-input" value={licence.number} onChange={(event) => setLicence({ ...licence, number: event.target.value })} required /></label><label className="field-label">Licence expiry<input className="field-input" type="date" min={slots.end_at?.slice(0, 10)} value={licence.expiry} onChange={(event) => setLicence({ ...licence, expiry: event.target.value })} required /></label></div>}<div className="mt-3 flex flex-wrap gap-2"><button className="secondary-button" onClick={() => speakReadback(selected)}><Volume2 size={15} /> Read aloud</button><button className="primary-button" onClick={confirmBooking} disabled={busy || (slots.driver_preference === 'self_drive' && !(licence.name && licence.number && licence.expiry))}><Check size={16} /> Yes, request booking</button></div></div>}
      <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); sendTurn(); }}><button type="button" className={`voice-button ${listening ? 'recording' : ''}`} aria-label={listening ? 'Stop recording' : 'Speak your request'} title={listening ? 'Stop recording' : 'Speak your request'} disabled={transcribing || busy} onClick={listening ? stopVoice : startVoice}>{listening ? <Square size={16} /> : <Mic size={18} />}</button><div className="min-w-0 flex-1"><input value={text} onChange={(event) => setText(event.target.value)} placeholder={transcribing ? 'Transcribing audio…' : listening ? 'Recording… click stop when finished' : 'Type your trip details…'} aria-label="Trip details" />{listening && <p className="live-transcript">Recording. Click stop when you have finished speaking.</p>}{transcribing && <p className="live-transcript">Transcribing audio…</p>}{transcript && !listening && !transcribing && <p className="live-transcript">Transcript: {transcript}</p>}</div><button className="send-button" disabled={!text.trim() || busy || transcribing} aria-label="Send request"><ArrowRight size={18} /></button></form>
    </section><aside className="assistant-aside"><div className="surface-panel"><p className="eyebrow-light">TRIP DETAILS</p><dl className="slot-list">{[['Purpose', slots.purpose], ['Passengers', slots.passenger_count], ['Dates', slots.start_at && `${shortDate(slots.start_at)} – ${shortDate(slots.end_at)}`], ['Pickup', slots.pickup_location], ['Destination', slots.destination], ['Budget', slots.budget_inr == null ? 'No fixed budget' : money(slots.budget_inr)], ['Driver', slots.driver_preference && formatStatus(slots.driver_preference)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}</dl></div><div className="assistant-note"><ShieldCheck size={16} /><p>Suggestions are based on garage availability and stored rates. Your request is not booked until you confirm.</p></div></aside></div>
  </div>;
}

export default function Portal() {
  const [user, setUser] = useState(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [page, setPage] = useState('overview');
  const [cars, setCars] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState(null);
  const [reportCars, setReportCars] = useState([]);
  const [period, setPeriod] = useState({ from: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10), to: TODAY });
  const [fleetFilters, setFleetFilters] = useState({ search: '', type: '', seats: '', fuel: '' });
  const [assistantDraft, setAssistantDraft] = useState(null);
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let active = true;
    api('/api/auth/me').then(({ user: current }) => {
      if (active) { setUser(current); setPage(initialPage(current.role)); }
    }).catch(() => {}).finally(() => { if (active) setAuthResolved(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    const load = async () => {
      setLoadError('');
      try {
        if (page === 'overview') {
          const [overview, bookingData] = await Promise.all([
            api(`/api/reports/summary?from=${period.from}&to=${period.to}`), api('/api/bookings'),
          ]);
          if (active) { setSummary(overview); setBookings(bookingData.bookings); }
        } else if (page === 'fleet') {
          const { cars: results } = await api('/api/cars/management');
          if (active) setCars(results);
        } else if (page === 'cars') {
          const { cars: results } = await api('/api/cars');
          if (active) setCars(results);
        } else if (page === 'bookings' || page === 'my-bookings') {
          const { bookings: results } = await api('/api/bookings');
          if (active) setBookings(results);
        } else if (page === 'employees') {
          const { employees: results } = await api('/api/employees');
          if (active) setEmployees(results);
        } else if (page === 'accounts') {
          const { accounts: results } = await api('/api/accounts');
          if (active) setAccounts(results);
        } else if (page === 'expenses') {
          const { expenses: results } = await api('/api/expenses');
          if (active) setExpenses(results);
        } else if (page === 'reports') {
          const [overview, performance] = await Promise.all([
            api(`/api/reports/summary?from=${period.from}&to=${period.to}`),
            api(`/api/reports/cars?from=${period.from}&to=${period.to}`),
          ]);
          if (active) { setSummary(overview); setReportCars(performance.cars); }
        }
      } catch (error) { if (active) setLoadError(error.message); }
    };
    load();
    return () => { active = false; };
  }, [user, page, version, period.from, period.to]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  function notify(message, error = false) { setToast({ message, error }); }
  function refresh() { setVersion((value) => value + 1); }
  async function loadCars(path) {
    try { const result = await api(path); setCars(result.cars); }
    catch (error) { notify(error.message, true); }
  }
  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null); setPage('overview');
  }

  if (!authResolved) return <main className="portal-startup"><span className="public-brand-mark"><CarFront size={21} /></span><span>wayfare<span className="brand-period">.</span></span></main>;
  if (!user) return <PublicHome onSignedIn={(current) => { setUser(current); setPage(initialPage(current.role)); }} />;
  const activePages = PAGE_OPTIONS[user.role] ?? [];
  const visiblePage = activePages.some(([key]) => key === page) ? page : initialPage(user.role);

  return <>
    <AppShell user={user} page={visiblePage} setPage={setPage} onLogout={logout}>
      {loadError && <p role="alert" className="alert-error mb-5">{loadError}</p>}
      {visiblePage === 'overview' && <Overview summary={summary} bookings={bookings} onNavigate={setPage} />}
      {visiblePage === 'fleet' && <FleetPage cars={cars} user={user} filters={fleetFilters} setFilters={setFleetFilters} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'tracking' && <TrackingPage />}
      {visiblePage === 'bookings' && <BookingsPage bookings={bookings} user={user} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'my-bookings' && <BookingsPage bookings={bookings} user={user} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'cars' && <CustomerCars key={assistantDraft?.start_at ?? 'browse'} cars={cars} user={user} onRefresh={loadCars} onBooked={() => { setPage('my-bookings'); refresh(); }} notify={notify} assistantDraft={assistantDraft} clearAssistantDraft={(clear = true) => { if (clear) setAssistantDraft(null); }} />}
      {visiblePage === 'employees' && <EmployeesPage employees={employees} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'accounts' && <AccountsPage accounts={accounts} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'expenses' && <ExpensesPage expenses={expenses} onRefresh={refresh} notify={notify} />}
      {visiblePage === 'reports' && <ReportsPage summary={summary} reportCars={reportCars} period={period} setPeriod={setPeriod} />}
      {visiblePage === 'assistant' && <AssistantPage onConfirmed={() => { setPage('my-bookings'); refresh(); }} notify={notify} setAssistantDraft={setAssistantDraft} />}
    </AppShell>
    {toast && <div className={`toast ${toast.error ? 'error' : ''}`} role="status">{toast.error ? <X size={16} /> : <Check size={16} />}{toast.message}</div>}
  </>;
}