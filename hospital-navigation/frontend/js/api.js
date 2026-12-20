async function request(path, options = {}) {
    const response = await fetch(path, {
        credentials: 'same-origin',
        ...options,
        headers: {
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers
        }
    });

    let data = null;
    if (response.status !== 204) {
        const contentType = response.headers.get('content-type') || '';
        data = contentType.includes('application/json')
            ? await response.json()
            : { error: await response.text() };
    }

    if (!response.ok) {
        const error = new Error(data && data.error ? data.error : `Request failed with status ${response.status}.`);
        error.status = response.status;
        throw error;
    }
    return data;
}

const jsonBody = (body) => ({ method: 'POST', body: JSON.stringify(body) });

export const API = {
    departments: (filters = {}) => {
        const params = new URLSearchParams();
        if (typeof filters === 'string') params.set('q', filters);
        else Object.entries(filters).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') params.set(key, value);
        });
        const query = params.toString();
        return request(`/api/departments${query ? `?${query}` : ''}`);
    },
    department: (id) => request(`/api/departments/${id}`),
    createDepartment: (data) => request('/api/departments', jsonBody(data)),
    updateDepartment: (id, data) => request(`/api/departments/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    deleteDepartment: (id) => request(`/api/departments/${id}`, { method: 'DELETE' }),
    floors: () => request('/api/floors'),
    floor: (id) => request(`/api/floors/${id}`),
    updateFloor: (id, data) => request(`/api/floors/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    lifts: () => request('/api/lifts'),
    route: (from, to) => request(`/api/navigation/route?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    navigate: (from, destinationDepartmentId, accessibilityOptions = {}) =>
        request('/api/navigation', jsonBody({ from, destinationDepartmentId, accessibilityOptions })),
    navigation: (id) => request(`/api/navigation/${id}`),
    navigationHistory: () => request('/api/navigation/mine'),
    dashboard: () => request('/api/dashboard'),
    health: () => request('/api/health'),
    adminDashboard: () => request('/api/dashboard/admin'),
    ratings: (departmentId) => request(`/api/ratings/${departmentId}`),
    ratingSummary: () => request('/api/ratings/summary'),
    submitRating: (body) => request('/api/ratings', jsonBody(body)),
    updateRating: (departmentId, body) => request(`/api/ratings/${departmentId}`, { method: 'PUT', body: JSON.stringify(body) }),
    sendFeedback: (body) => request('/api/ratings', jsonBody({
        ...body,
        reviewerName: body.name,
        review: body.message
    })),
    feedbackSummary: () => request('/api/ratings/summary'),
    register: (body) => request('/api/auth/register', jsonBody(body)),
    login: (body) => request('/api/auth/login', jsonBody(body)),
    currentUser: () => request('/api/auth/me'),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    adminUsers: (page = 1) => request(`/api/admin/users?page=${page}`),
    updateUser: (id, body) => request(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
    adminRatings: (page = 1) => request(`/api/admin/ratings?page=${page}`),
    deleteRating: (id) => request(`/api/admin/ratings/${id}`, { method: 'DELETE' }),
    adminNavigation: (page = 1) => request(`/api/admin/navigation?page=${page}`),
    adminActivity: (page = 1) => request(`/api/admin/activity?page=${page}`),
    adminDatabase: () => request('/api/admin/database'),
    reports: () => request('/api/admin/reports')
};
