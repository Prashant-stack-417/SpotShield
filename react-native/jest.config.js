module.exports = {
  // Cold React Native transforms can exceed Jest's default on CI.
  testTimeout: 30000,
  preset: '@react-native/jest-preset',
};
