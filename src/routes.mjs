export const routes = {
    home: /^\/home\/?$/,
    guestHome: /^\/social\/?$/,
    profile: /^\/user\/[^/]+\/?$/,
    social: /^\/(?:anime|manga)\/\d+(?:\/[^/]+)?\/social\/?$/,
};

export function currentFeed(path) {
    return Object.keys(routes).find(name => routes[name].test(path));
}
