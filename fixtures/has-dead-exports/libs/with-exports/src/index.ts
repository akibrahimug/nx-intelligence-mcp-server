export const used = (): string => 'I am referenced';

export const unusedAlpha = (): string => 'nobody calls me';

export const unusedBeta = (): number => 42;

export class UnusedClass {
  hello(): string {
    return 'never instantiated';
  }
}
