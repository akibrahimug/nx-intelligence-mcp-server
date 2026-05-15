import { capitalize } from '@clean/utils';

export const greet = (name: string): string => `Hello, ${capitalize(name)}!`;
