/** Детерминированный ГПСЧ (mulberry32): одинаковый аккаунт → одинаковые демо-подписчики. */
export class Rng {
  private s: number
  constructor(seed: number) {
    this.s = seed >>> 0
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1))
  }
  chance(p: number): boolean {
    return this.next() < p
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)]
  }
  /** Взвешенный выбор: weight(item) → число. */
  weighted<T>(arr: readonly T[], weight: (x: T) => number): T {
    let total = 0
    for (const x of arr) total += weight(x)
    let r = this.next() * total
    for (const x of arr) {
      r -= weight(x)
      if (r <= 0) return x
    }
    return arr[arr.length - 1]
  }
  normal(mean: number, sd: number): number {
    const u = 1 - this.next()
    const v = this.next()
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
  }
}
