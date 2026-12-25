export const config = {
    remove: {
        images: false,
        gifs: false,
        videos: false,
        text: false,
        uncommented: false,
        unliked: false,
        containsStrings: [],
    },
    options: {
        targetLoadCount: 2,
        caseSensitive: false,
        reverseConditions: false,
        linkedConditions: [],
    },
    runOn: {
        home: true,
        social: true,
        profile: false,
        guestHome: false,
    },
};
