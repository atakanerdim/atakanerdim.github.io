// Numbers that the page and the tests share.

// 380 groups of 16 towers: 6,080 attempts.
export const TRAINING_STEPS = 380;

// A first visit starts from one of these. Nearly every seed learns well, but a few get stuck;
// these were checked (see tests/). "Start over" uses any seed, including the unlucky ones.
export const FIRST_SEEDS = [1, 3, 7, 12, 15, 19, 20, 21, 23, 24, 27, 28, 30, 34, 36, 41, 42, 44, 45, 47];
