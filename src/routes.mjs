export const routes = {
    home: /^\/home\/?$/,
    guestHome: /^\/social\/?$/,
    profile: /^\/user\/[^/]+\/?$/,
    social: /^\/(?:anime|manga)\/\d+(?:\/[^/]+)?\/social\/?$/,
};

export const feedNames = Object.keys(routes);

export function currentFeed(path) {
    return feedNames.find(name => routes[name].test(path));
}
