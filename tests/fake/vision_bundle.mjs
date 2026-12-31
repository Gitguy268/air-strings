// Stands in for MediaPipe in tracker.test.js: finds what the test puts in the picture, and notes who looked.
export const FilesetResolver = { forVisionTasks: async () => ({}) };
export const ImageSegmenter = {};
export const looks = [];
export const HandLandmarker = {
  async createFromOptions(_, { numHands }) {
    return {
      close() {},
      detectForVideo({ hands, blind }) {
        looks.push(numHands);
        const found = numHands === 1 && blind ? [] : hands.slice(0, numHands);
        return { landmarks: found, worldLandmarks: found.map(() => []), handedness: found.map(() => [{ categoryName: 'Left', score: 1 }]) };
      },
    };
  },
};
