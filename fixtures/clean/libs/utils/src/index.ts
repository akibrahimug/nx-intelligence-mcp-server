export const capitalize = (s: string): string => {
  const first = s[0];
  return first === undefined ? s : first.toUpperCase() + s.slice(1);
};
