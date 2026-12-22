export const config = {
    remove: {
        images: false, // Excludes GIFs. Enable gifs separately.
        gifs: false,
        videos: false, // Includes YouTube embeds.
        text: false, // Text posts and messages without media.
        uncommented: false,
        unliked: false,
        containsStrings: [], // ['A', 'B'] matches either term. [['A', 'B']] requires both.
    },
    options: {
        targetLoadCount: 2, // Minimum visible new cards on initial load and each Load More click.
        caseSensitive: false,
        reverseConditions: false, // Keep only matching cards. With no active rules, keep everything.
        linkedConditions: [], // ['images', 'unliked'] requires both and overrides their individual switches.
    },
    runOn: {
        home: true,
        social: true, // Recent Activity on anime and manga pages.
        profile: false,
        guestHome: false, // Signed-out feed at /social.
    },
};
