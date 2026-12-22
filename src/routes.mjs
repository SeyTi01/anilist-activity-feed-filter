export const routes = {
    home: /^\/home\/?$/,
    guestHome: /^\/social\/?$/,
    profile: /^\/user\/[^/]+\/?$/,
    social: /^\/(?:anime|manga)\/\d+(?:\/[^/]+)?\/social\/?$/,
};

export function isAllowed(path, runOn) {
    return Object.keys(routes).some(name => runOn[name] && routes[name].test(path));
}
