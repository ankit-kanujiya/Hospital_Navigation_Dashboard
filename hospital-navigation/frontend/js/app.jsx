import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { API } from './api.js';
import { floorLabel, floorTab, shortName, useDebounced, wingColor, WING_COLORS } from './utils.js';

function FloorMap({ floor, floorInfo, depts, lifts, route, selectedId, onPick }) {
    const seg = route && route.segments.find((s) => s.floor === floor);
    const here = depts.filter((d) => d.floor === floor);
    const liftLocations = floorInfo?.liftLocations || lifts.filter((location) => location.floor === floor);
    const stairs = floorInfo?.staircaseLocations || [];
    const exits = floorInfo?.exitLocations || [];
    return (
        <svg className="map" viewBox={`0 0 ${floorInfo?.mapInfo?.width || 100} ${floorInfo?.mapInfo?.height || 100}`} role="img" aria-label={`Map of ${floorLabel(floor)}`}>
            <rect x="2" y="2" width="96" height="96" className="map-outline" />
            <rect x="2" y="44" width="96" height="12" className="map-corridor" />
            <rect x="44" y="2" width="12" height="96" className="map-corridor" />
            {liftLocations.map((lift) => (
                <g key={`${lift.name}-${lift.x}-${lift.y}`} aria-label={lift.name}>
                    <rect x={lift.x - 3} y={lift.y - 3} width="6" height="6" className="map-lift" />
                    <text x={lift.x} y={lift.y + 1} className="map-lift-text">Lift</text>
                </g>
            ))}
            {stairs.map((stair, index) => (
                <g key={`stair-${index}`} className="map-facility">
                    <rect x={stair.x - 2.5} y={stair.y - 2.5} width="5" height="5" rx="1" />
                    <text x={stair.x} y={stair.y + .8}>Stairs</text>
                </g>
            ))}
            {exits.map((exit, index) => (
                <g key={`exit-${index}`} className="map-exit">
                    <circle cx={exit.x} cy={exit.y} r="2.5" />
                    <text x={exit.x} y={exit.y - 4}>Exit</text>
                </g>
            ))}
            {seg && <polyline points={seg.points.map((p) => p.join(',')).join(' ')} className="map-route" />}
            {here.map((d) => {
                const isEnd = route && route.to.id === d.id;
                const isStart = route && route.from.id === d.id;
                return (
                    <g key={d.id} className="map-dept" onClick={() => onPick(d.id)} tabIndex="0"
                        onKeyDown={(e) => e.key === 'Enter' && onPick(d.id)}>
                        <circle cx={d.x} cy={d.y} r={isEnd || isStart || d.id === selectedId ? 3.4 : 2.4}
                            fill={isEnd || d.category === 'Emergency' ? '#C8312B' : isStart ? '#1E8E5A' : wingColor(d.wing)} />
                        <text x={d.x} y={d.y + 6.2} textAnchor="middle">{shortName(d.name)}</text>
                    </g>
                );
            })}
        </svg>
    );
}

function Feedback({ depts, user, onSubmitted, onRequireAuth }) {
    const [form, setForm] = useState({ name: '', departmentId: '', rating: 10, message: '' });
    const [existingRating, setExistingRating] = useState(null);
    const [status, setStatus] = useState(null);
    const [hoverRating, setHoverRating] = useState(0);
    const [busy, setBusy] = useState(false);
    const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

    useEffect(() => {
        setExistingRating(null);
        if (!form.departmentId || !user) return undefined;

        let current = true;
        API.ratings(form.departmentId)
            .then((result) => {
                if (!current) return;
                setExistingRating(result.myRating);
                if (result.myRating) {
                    setForm((value) => ({
                        ...value,
                        rating: result.myRating.rating,
                        message: result.myRating.review
                    }));
                }
            })
            .catch((requestError) => {
                if (current) setStatus({ ok: false, text: requestError.message });
            });
        return () => { current = false; };
    }, [form.departmentId, user && user.id]);

    const submit = async (e) => {
        e.preventDefault();
        setStatus(null);
        setBusy(true);
        try {
            const result = existingRating
                ? await API.updateRating(form.departmentId, { rating: form.rating, review: form.message })
                : await API.sendFeedback(form);
            setExistingRating({ rating: result.rating, review: result.review });
            setStatus({ ok: true, text: existingRating ? 'Your rating was updated.' : 'Your rating was saved. Thank you.' });
            setForm((current) => ({ ...current, name: '', message: result.review, rating: result.rating }));
            if (onSubmitted) onSubmitted();
        } catch (err) {
            setStatus({ ok: false, text: err.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="card feedback">
            <h2>Rate a department</h2>
            <p className="meta">Ratings are out of 10. Each account can leave one review per department and update it later.</p>
            {!user ? (
                <div className="rating-signin">
                    <p>Sign in or create an account to leave a verified rating.</p>
                    <button className="btn" type="button" onClick={onRequireAuth}>Sign in to rate</button>
                </div>
            ) : (
            <form onSubmit={submit}>
                <label>Department
                    <select value={form.departmentId} onChange={(event) => {
                        setExistingRating(null);
                        setStatus(null);
                        setForm((current) => ({ ...current, departmentId: event.target.value, rating: 10, message: '' }));
                    }} required>
                        <option value="">Choose a department</option>
                        {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </select>
                </label>
                <fieldset className="rating-fieldset">
                    <legend>Your rating</legend>
                    <div className="star-picker" role="radiogroup" aria-label="Rating out of 10">
                        {Array.from({ length: 10 }, (_, index) => {
                            const value = index + 1;
                            const active = value <= (hoverRating || form.rating);
                            return (
                                <button key={value} className={active ? 'star-button selected' : 'star-button'}
                                    type="button" role="radio" aria-checked={form.rating === value}
                                    tabIndex={form.rating === value ? 0 : -1}
                                    aria-label={`${value} out of 10 stars`}
                                    onKeyDown={(event) => {
                                        if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                                            event.preventDefault();
                                            const next = Math.min(10, value + 1);
                                            setForm((current) => ({ ...current, rating: next }));
                                            event.currentTarget.parentElement.children[next - 1].focus();
                                        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
                                            event.preventDefault();
                                            const next = Math.max(1, value - 1);
                                            setForm((current) => ({ ...current, rating: next }));
                                            event.currentTarget.parentElement.children[next - 1].focus();
                                        }
                                    }}
                                    onMouseEnter={() => setHoverRating(value)}
                                    onMouseLeave={() => setHoverRating(0)}
                                    onFocus={() => setHoverRating(value)}
                                    onBlur={() => setHoverRating(0)}
                                    onClick={() => setForm((current) => ({ ...current, rating: value }))}>
                                    ★
                                </button>
                            );
                        })}
                        <strong>{hoverRating || form.rating}/10</strong>
                    </div>
                </fieldset>
                <label>Your name (optional)
                    <input value={form.name} onChange={set('name')} maxLength="80" />
                </label>
                <label>Comments
                    <textarea value={form.message} onChange={set('message')} maxLength="1000" rows="3" />
                </label>
                <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving rating…' : existingRating ? 'Update your rating' : 'Submit rating'}</button>
                {status && <p className={status.ok ? 'ok' : 'err'} role="status">{status.text}</p>}
            </form>
            )}
        </section>
    );
}

function RatingSummary({ departmentId }) {
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let current = true;
        API.ratings(departmentId)
            .then((result) => { if (current) setSummary(result); })
            .catch((requestError) => { if (current) setError(requestError.message); });
        return () => { current = false; };
    }, [departmentId]);

    if (error) return <p className="err" role="alert">{error}</p>;
    if (!summary) return <p className="meta">Loading department reviews…</p>;

    return (
        <div className="rating-summary">
            <strong>{summary.averageRating.toFixed(1)} / 10</strong>
            <span>{summary.totalReviews} {summary.totalReviews === 1 ? 'review' : 'reviews'}</span>
            {summary.reviews.slice(0, 3).map((review) => (
                <blockquote key={review.id}>
                    <span>{'★'.repeat(review.rating)} · {review.rating}/10 · {review.reviewerName}</span>
                    {review.review && <p>{review.review}</p>}
                </blockquote>
            ))}
        </div>
    );
}

function AuthPanel({ onAuthenticated, onClose }) {
    const [mode, setMode] = useState('login');
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            const result = mode === 'login'
                ? await API.login({ email, password })
                : await API.register({ name, email, password });
            onAuthenticated(result.user);
            onClose();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="card auth-card">
            <div className="panel-heading">
                <div>
                    <span className="eyebrow">ACCOUNT</span>
                    <h2>{mode === 'login' ? 'Sign in' : 'Create visitor account'}</h2>
                </div>
                <button className="linklike" type="button" onClick={onClose}>Close</button>
            </div>
            <form onSubmit={submit}>
                {mode === 'register' && (
                    <label>Full name
                        <input value={name} onChange={(event) => setName(event.target.value)} minLength="2" maxLength="80" required />
                    </label>
                )}
                <label>Email
                    <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength="254" required />
                </label>
                <label>Password
                    <input type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === 'login' ? 1 : 10} maxLength="128" required />
                </label>
                {mode === 'register' && <p className="meta">Use 10+ characters with uppercase, lowercase, a number, and a symbol.</p>}
                {error && <p className="err" role="alert">{error}</p>}
                <button className="btn" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Register'}</button>
                <button className="linklike auth-switch" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
                    {mode === 'login' ? 'Create a visitor account' : 'I already have an account'}
                </button>
            </form>
        </section>
    );
}

function AdminDashboard({ onClose, onDataChanged }) {
    const blankForm = {
        name: '', category: '', description: '', floor: 0, wing: 'A', room: '',
        x: 50, y: 50, hours: '', isOpen24Hours: false, phone: '', email: '', status: 'active'
    };
    const [form, setForm] = useState(blankForm);
    const [editingId, setEditingId] = useState(null);
    const [departments, setDepartments] = useState([]);
    const [floors, setFloors] = useState([]);
    const [stats, setStats] = useState(null);
    const [ratingAnalytics, setRatingAnalytics] = useState([]);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);

    const load = async () => {
        const [dashboard, allDepartments, allFloors, ratings] = await Promise.all([
            API.adminDashboard(),
            API.departments({ status: 'all' }),
            API.floors(),
            API.ratingSummary()
        ]);
        setStats(dashboard);
        setDepartments(allDepartments);
        setFloors(allFloors);
        setRatingAnalytics(ratings);
    };

    useEffect(() => {
        load().catch((requestError) => setError(requestError.message));
    }, []);

    const updateForm = (field) => (event) => {
        const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
        setForm((current) => ({ ...current, [field]: value }));
    };

    const save = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        setNotice('');
        const payload = {
            ...form,
            floor: Number(form.floor),
            x: Number(form.x),
            y: Number(form.y)
        };
        try {
            if (editingId) await API.updateDepartment(editingId, payload);
            else await API.createDepartment(payload);
            setForm(blankForm);
            setEditingId(null);
            setNotice(editingId ? 'Department updated.' : 'Department added.');
            await load();
            await onDataChanged();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    };

    const edit = (department) => {
        setEditingId(department.id);
        setForm({
            ...blankForm,
            ...department,
            floor: String(department.floor),
            x: String(department.x),
            y: String(department.y)
        });
        setNotice('');
    };

    const remove = async (department) => {
        if (!window.confirm(`Permanently delete ${department.name}?`)) return;
        setError('');
        setNotice('');
        try {
            await API.deleteDepartment(department.id);
            setNotice('Department deleted.');
            if (editingId === department.id) {
                setForm(blankForm);
                setEditingId(null);
            }
            await load();
            await onDataChanged();
        } catch (requestError) {
            setError(requestError.message);
        }
    };

    return (
        <section className="card admin-panel">
            <div className="panel-heading">
                <div>
                    <span className="eyebrow">ADMINISTRATION</span>
                    <h2>Hospital management</h2>
                </div>
                <button className="linklike" type="button" onClick={onClose}>Close dashboard</button>
            </div>

            {stats && (
                <div className="admin-stats">
                    <span><strong>{stats.activeDepartments}</strong> active departments</span>
                    <span><strong>{stats.totalUsers}</strong> users</span>
                    <span><strong>{stats.searchesToday}</strong> searches today</span>
                    <span><strong>{stats.savedNavigations}</strong> saved routes</span>
                    <span><strong>{stats.totalReviews}</strong> reviews</span>
                </div>
            )}

            <section className="rating-analytics" aria-label="Department rating analytics">
                <h3>Department rating analytics</h3>
                {ratingAnalytics.length === 0 ? <p className="meta">No ratings have been submitted yet.</p> : (
                    ratingAnalytics.map((rating) => (
                        <div className="analytics-row" key={rating.departmentId}>
                            <span>{rating.department}</span>
                            <div className="analytics-track" aria-label={`${rating.averageRating} out of 10`}>
                                <span style={{ width: `${rating.averageRating * 10}%` }} />
                            </div>
                            <strong>{rating.averageRating.toFixed(1)}/10</strong>
                            <small>{rating.totalReviews} reviews</small>
                        </div>
                    ))
                )}
            </section>

            <div className="admin-layout">
                <form className="admin-form" onSubmit={save}>
                    <h3>{editingId ? 'Edit department' : 'Add department'}</h3>
                    <label>Name
                        <input value={form.name} onChange={updateForm('name')} maxLength="100" required />
                    </label>
                    <label>Category
                        <input value={form.category} onChange={updateForm('category')} maxLength="60" required />
                    </label>
                    <label>Description
                        <textarea value={form.description} onChange={updateForm('description')} maxLength="500" rows="2" />
                    </label>
                    <div className="form-grid">
                        <label>Floor
                            <select value={form.floor} onChange={updateForm('floor')} required>
                                {floors.map((item) => <option key={item.floorNumber} value={item.floorNumber}>{item.name}</option>)}
                            </select>
                        </label>
                        <label>Wing
                            <input value={form.wing} onChange={updateForm('wing')} maxLength="20" required />
                        </label>
                        <label>Room
                            <input value={form.room} onChange={updateForm('room')} maxLength="30" />
                        </label>
                        <label>Opening hours
                            <input value={form.hours} onChange={updateForm('hours')} maxLength="100" />
                        </label>
                        <label>Map X (0–100)
                            <input type="number" value={form.x} onChange={updateForm('x')} min="0" max="100" required />
                        </label>
                        <label>Map Y (0–100)
                            <input type="number" value={form.y} onChange={updateForm('y')} min="0" max="100" required />
                        </label>
                        <label>Phone
                            <input value={form.phone} onChange={updateForm('phone')} maxLength="40" />
                        </label>
                        <label>Email
                            <input type="email" value={form.email} onChange={updateForm('email')} maxLength="254" />
                        </label>
                        <label>Status
                            <select value={form.status} onChange={updateForm('status')}>
                                <option value="active">Available</option>
                                <option value="inactive">Unavailable</option>
                            </select>
                        </label>
                    </div>
                    <label className="checkbox-label">
                        <input type="checkbox" checked={form.isOpen24Hours} onChange={updateForm('isOpen24Hours')} />
                        Open 24 hours
                    </label>
                    {error && <p className="err" role="alert">{error}</p>}
                    {notice && <p className="ok" role="status">{notice}</p>}
                    <div className="button-row">
                        <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add department'}</button>
                        {editingId && <button className="btn btn-secondary" type="button" onClick={() => { setEditingId(null); setForm(blankForm); }}>Cancel</button>}
                    </div>
                </form>

                <div className="admin-directory">
                    <h3>Departments <span>{departments.length}</span></h3>
                    <div className="table-scroll">
                        <table>
                            <thead><tr><th>Department</th><th>Floor / Wing</th><th>Availability</th><th>Actions</th></tr></thead>
                            <tbody>
                                {departments.map((department) => (
                                    <tr key={department.id}>
                                        <td><strong>{department.name}</strong><small>{department.room}</small></td>
                                        <td>{floorLabel(department.floor)} · {department.wing}</td>
                                        <td>{department.status === 'active' ? 'Available' : 'Unavailable'}{department.isOpen24Hours ? ' · 24/7' : ''}</td>
                                        <td className="table-actions">
                                            <button className="linklike" type="button" onClick={() => edit(department)}>Edit</button>
                                            <button className="linklike danger-link" type="button" onClick={() => remove(department)}>Delete</button>
                                        </td>
                                    </tr>
                                ))}
                                {departments.length === 0 && <tr><td colSpan="4">No departments available.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    {stats && stats.recentNavigation.length > 0 && (
                        <div className="recent-routes">
                            <h3>Recent navigation</h3>
                            {stats.recentNavigation.map((item) => (
                                <p key={item.id}>{item.startLocationName} → {item.destinationDepartmentName} · {item.distance} m</p>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}

function App() {
    const [loading, setLoading] = useState(true);
    const [all, setAll] = useState([]);
    const [lifts, setLifts] = useState([]);
    const [floorRecords, setFloorRecords] = useState([]);
    const [stats, setStats] = useState(null);
    const [list, setList] = useState([]);
    const [q, setQ] = useState('');
    const dq = useDebounced(q);
    const [filterFloor, setFilterFloor] = useState('');
    const [wingFilter, setWingFilter] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [route, setRoute] = useState(null);
    const [floor, setFloor] = useState(0);
    const [picked, setPicked] = useState(null);
    const [user, setUser] = useState(null);
    const [showAuth, setShowAuth] = useState(false);
    const [adminOpen, setAdminOpen] = useState(false);
    const [ratingVersion, setRatingVersion] = useState(0);
    const [databaseConnected, setDatabaseConnected] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let current = true;
        Promise.all([API.departments(), API.lifts(), API.floors(), API.dashboard()])
            .then(([departments, liftLocations, floorsData, dashboard]) => {
                if (!current) return;
                setAll(departments);
                setList(departments);
                setLifts(liftLocations);
                setFloorRecords(floorsData);
                setStats(dashboard);
                setFrom((value) => value || (departments.length ? String(departments[0].id) : ''));
                if (floorsData.length) setFloor(floorsData[0].floorNumber);
                setLoading(false);
            })
            .catch((requestError) => {
                if (current) {
                    setError(requestError.message);
                    setLoading(false);
                }
            });
        API.health()
            .then((health) => { if (current) setDatabaseConnected(health.database === 'connected'); })
            .catch(() => { if (current) setDatabaseConnected(false); });
        API.currentUser()
            .then(({ user: currentUser }) => { if (current) setUser(currentUser); })
            .catch((requestError) => {
                if (current && requestError.status !== 401) setError(requestError.message);
            });
        return () => { current = false; };
    }, []);

    useEffect(() => {
        const filters = { q: dq };
        if (filterFloor !== '') filters.floor = filterFloor;
        if (wingFilter !== '') filters.wing = wingFilter;
        API.departments(filters).then(setList).catch((requestError) => setError(requestError.message));
    }, [dq, filterFloor, wingFilter]);

    useEffect(() => {
        if (!from || !to) {
            setRoute(null);
            return undefined;
        }
        if (from === to) {
            setRoute(null);
            setError('Choose a destination different from your starting point.');
            return undefined;
        }
        let current = true;
        setError('');
        API.navigate(from, to, { avoidStairs: true })
            .then((navigation) => {
                if (current) {
                    setRoute(navigation);
                    setFloor(navigation.segments[0].floor);
                    API.dashboard().then(setStats).catch((requestError) => setError(requestError.message));
                }
            })
            .catch((requestError) => {
                if (current) {
                    setRoute(null);
                    setError(requestError.message);
                }
            });
        return () => { current = false; };
    }, [from, to]);

    useEffect(() => {
        if (!to) {
            setPicked(null);
            return undefined;
        }
        let current = true;
        API.department(to)
            .then((department) => { if (current) setPicked(department); })
            .catch((requestError) => { if (current) setError(requestError.message); });
        return () => { current = false; };
    }, [to]);

    const floors = floorRecords.map((record) => record.floorNumber);
    const wings = [...new Set(all.map((department) => department.wing))].sort();
    const refreshData = async () => {
        const [departments, liftLocations, floorsData, dashboard] = await Promise.all([
            API.departments(),
            API.lifts(),
            API.floors(),
            API.dashboard()
        ]);
        setAll(departments);
        setLifts(liftLocations);
        setFloorRecords(floorsData);
        setStats(dashboard);
    };

    const handleAuthentication = (authenticatedUser) => {
        setUser(authenticatedUser);
        setShowAuth(false);
        if (authenticatedUser.role === 'admin') setAdminOpen(true);
    };

    const signOut = async () => {
        try {
            await API.logout();
            setUser(null);
            setAdminOpen(false);
            setError('');
        } catch (requestError) {
            setError(requestError.message);
        }
    };

    return (
        <div className="app-shell">
            <aside className="app-sidebar">
                <a className="sidebar-brand" href="#overview">
                    <span className="badge" aria-hidden="true">H</span>
                    <span><strong>CityCare</strong><small>HOSPITAL</small></span>
                </a>
                <nav className="sidebar-nav" aria-label="Main navigation">
                    <span className="sidebar-label">WORKSPACE</span>
                    <a href="#overview"><span aria-hidden="true">▦</span> Overview</a>
                    <a href="#directory"><span aria-hidden="true">⌕</span> Departments</a>
                    <a href="#wayfinding"><span aria-hidden="true">⌖</span> Wayfinding</a>
                    <a href="#ratings"><span aria-hidden="true">☆</span> Ratings & reviews</a>
                    <span className="sidebar-label">MANAGEMENT</span>
                    <button type="button" onClick={() => {
                        if (user && user.role === 'admin') setAdminOpen((open) => !open);
                        else setShowAuth(true);
                    }}>
                        <span aria-hidden="true">⚙</span> Admin dashboard
                    </button>
                </nav>
                <div className="sidebar-footer">
                    <span className={databaseConnected ? 'database-indicator connected' : 'database-indicator'} />
                    <span><strong>{databaseConnected ? 'Database connected' : 'Database offline'}</strong><small>MongoDB status</small></span>
                </div>
            </aside>
            <div className="app-main">
            <header className="top">
                <span className="badge" aria-hidden="true">H</span>
                <div>
                    <h1>CityCare Hospital</h1>
                    <p>Hospital navigation dashboard</p>
                </div>
                <span className="live-status"><i /> Live directory</span>
                <div className="account-actions">
                    {user ? (
                        <>
                            <span className="user-label">{user.name} · {user.role}</span>
                            {user.role === 'admin' && (
                                <button className="header-button" type="button" onClick={() => setAdminOpen((open) => !open)}>
                                    {adminOpen ? 'Close admin' : 'Admin dashboard'}
                                </button>
                            )}
                            <button className="header-button header-button-quiet" type="button" onClick={signOut}>Sign out</button>
                        </>
                    ) : (
                        <button className="header-button" type="button" onClick={() => setShowAuth((open) => !open)}>
                            {showAuth ? 'Close sign in' : 'Sign in'}
                        </button>
                    )}
                </div>
            </header>

            <main className="dashboard" id="overview">
                <section className="stats-grid" aria-label="Hospital overview">
                    <article className="stat-card">
                        <span>Departments</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? stats.departments : '—'}</strong>}
                        <small>Available in the directory</small>
                    </article>
                    <article className="stat-card">
                        <span>Floors</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? stats.floors : '—'}</strong>}
                        <small>Ground floor + upper levels</small>
                    </article>
                    <article className="stat-card">
                        <span>Open 24 hours</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? stats.open24Hours : '—'}</strong>}
                        <small>Emergency, pharmacy and reception</small>
                    </article>
                    <article className="stat-card">
                        <span>Active departments</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? stats.activeDepartments : '—'}</strong>}
                        <small>Currently available</small>
                    </article>
                    <article className="stat-card">
                        <span>Navigation requests</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? stats.savedNavigations : '—'}</strong>}
                        <small>Saved in MongoDB</small>
                    </article>
                    <article className="stat-card">
                        <span>Average rating</span>
                        {loading ? <span className="skeleton-line" /> : <strong>{stats ? `${stats.averageRating.toFixed(1)} / 10` : '—'}</strong>}
                        <small>{stats ? `${stats.totalReviews} visitor reviews` : 'Loading reviews'}</small>
                    </article>
                </section>

                {error && <p className="err page-error" role="alert">{error}</p>}
                {showAuth && <AuthPanel onAuthenticated={handleAuthentication} onClose={() => setShowAuth(false)} />}
                {adminOpen && user && user.role === 'admin' && (
                    <AdminDashboard onClose={() => setAdminOpen(false)} onDataChanged={refreshData} />
                )}

                <div className="layout">
                <aside className="side">
                    <section className="card">
                        <div className="section-heading" id="wayfinding">
                            <span className="eyebrow">WAYFINDING</span>
                            <h2>Plan your visit</h2>
                        </div>
                        <label>You are at
                            <select value={from} onChange={(e) => setFrom(e.target.value)}>
                                {all.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                            </select>
                        </label>
                        <label>Going to
                            <select value={to} onChange={(e) => setTo(e.target.value)}>
                                <option value="">Choose a destination</option>
                                {all.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                            </select>
                        </label>
                        {error && <p className="err" role="alert">{error}</p>}
                    </section>

                    <section className="card" id="directory">
                        <div className="section-heading">
                            <span className="eyebrow">DIRECTORY</span>
                            <h2>Find a department</h2>
                        </div>
                        <label>Search departments
                            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try heart, lab or pharmacy" />
                        </label>
                        <div className="filter-grid">
                            <label>Floor
                                <select value={filterFloor} onChange={(event) => setFilterFloor(event.target.value)}>
                                    <option value="">All floors</option>
                                    {floors.map((number) => <option key={number} value={number}>{floorLabel(number)}</option>)}
                                </select>
                            </label>
                            <label>Wing
                                <select value={wingFilter} onChange={(event) => setWingFilter(event.target.value)}>
                                    <option value="">All wings</option>
                                    {wings.map((wing) => <option key={wing} value={wing}>Wing {wing}</option>)}
                                </select>
                            </label>
                        </div>
                        <ul className="list">
                            {loading && Array.from({ length: 5 }, (_, index) => <li className="skeleton-row" key={`skeleton-${index}`} />)}
                            {!loading && list.length === 0 && <li className="empty">No department matches “{q}”. Try a shorter word.</li>}
                            {!loading && list.map((d) => (
                                <li key={d.id}>
                                    <button className={String(d.id) === to ? 'row active' : 'row'} onClick={() => { setTo(String(d.id)); setFloor(d.floor); }}>
                                        <span className="dot" style={{ background: wingColor(d.wing) }} />
                                        <span className="grow"><strong>{d.name}</strong><small>{floorLabel(d.floor)}, Wing {d.wing}, {d.room}</small></span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                </aside>

                <section className="stage" id="floor-map">
                    <div className="tabs" role="tablist" aria-label="Floors">
                        {floors.map((f) => (
                            <button key={f} role="tab" aria-selected={f === floor} className={f === floor ? 'tab on' : 'tab'}
                                onClick={() => setFloor(f)} title={floorLabel(f)}>{floorTab(f)}</button>
                        ))}
                        <span className="floor-name">{floorLabel(floor)}</span>
                    </div>

                    <FloorMap floor={floor} floorInfo={floorRecords.find((record) => record.floorNumber === floor)}
                        depts={all} lifts={lifts} route={route} selectedId={picked && picked.id} onPick={(id) => setTo(String(id))} />

                    <div className="legend">
                        {Object.entries(WING_COLORS).map(([w, c]) => <span key={w}><i style={{ background: c }} />Wing {w}</span>)}
                        <span><i style={{ background: '#1E8E5A' }} />Start</span>
                        <span><i style={{ background: '#C8312B' }} />Destination</span>
                    </div>

                    {route ? (
                        <section className="card steps">
                            <h2>{route.distance} m · about {route.minutes} min</h2>
                            <ol>
                                {route.steps.map((s, i) => (
                                    <li key={i}><button className="linklike" onClick={() => setFloor(s.floor)}>{s.text}</button></li>
                                ))}
                            </ol>
                            {route.id && <p className="meta">Navigation saved to hospital history.</p>}
                        </section>
                    ) : (
                        !picked && <section className="card"><p className="empty">Pick a destination to see directions and the walking route.</p></section>
                    )}

                    {picked && (
                        <section className="card">
                            <h2>{picked.name}</h2>
                            <p>{picked.description}</p>
                            <p className="meta">{picked.hours} · {picked.phone} · Wing {picked.wing} · {picked.room}</p>
                            <RatingSummary key={`${picked.id}-${ratingVersion}`} departmentId={picked.id} />
                        </section>
                    )}
                    <div id="ratings">
                        <Feedback depts={all} user={user} onRequireAuth={() => setShowAuth(true)}
                            onSubmitted={() => {
                                setRatingVersion((version) => version + 1);
                                API.dashboard().then(setStats).catch((requestError) => setError(requestError.message));
                            }} />
                    </div>
                </section>
                </div>
            </main>
            </div>
        </div>
    );
}

createRoot(document.getElementById('root')).render(<App />);