import type { IsZero, Ord } from '../traits.ts'

// Numeric::try_new in crates/iroha_numeric/src/lib.rs on the pinned Iroha revision.
const MAX_MANTISSA = (1n << 96n) - 1n
const MAX_SCALE = 28n

/**
 * Exact, non-negative Iroha asset amount. A Decimal can be passed directly
 * wherever the generated Numeric structure is expected.
 */
export class Decimal implements IsZero, Ord<Decimal> {
  /** Unsigned integer before applying the decimal scale. */
  public readonly mantissa: bigint
  /** Number of digits to the right of the decimal point, including trailing zeros. */
  public readonly scale: bigint

  /** Wrap a decoded Numeric. Individual assets can impose a lower scale limit. */
  public constructor({ mantissa, scale }: { mantissa: bigint; scale: bigint }) {
    if (typeof mantissa !== 'bigint' || typeof scale !== 'bigint') {
      throw new TypeError('Expected bigint mantissa and scale')
    }
    if (mantissa < 0n || mantissa > MAX_MANTISSA) throw new RangeError('Expected an unsigned 96-bit mantissa')
    if (scale < 0n || scale > MAX_SCALE) throw new RangeError('Expected a scale between 0 and 28')
    this.mantissa = mantissa
    this.scale = scale
    Object.freeze(this)
  }

  /**
   * Parse unsigned decimal digits, optionally followed by a point and fractional digits.
   * Use text to keep the exact value and scale, for example `Decimal.parse('12.50')`.
   */
  public static parse(text: string): Decimal {
    if (typeof text !== 'string' || !/^\d+(?:\.\d+)?$/.test(text)) {
      throw new TypeError('Expected an unsigned decimal string')
    }
    const [whole, fraction = ''] = text.split('.')
    const digits = (whole + fraction).replace(/^0+/, '') || '0'
    // Bound the input to BigInt even for a very long string of digits.
    if (digits.length > MAX_MANTISSA.toString().length) throw new RangeError('Expected an unsigned 96-bit mantissa')
    return new Decimal({ mantissa: BigInt(digits), scale: BigInt(fraction.length) })
  }

  /** Compare values exactly, ignoring differences in scale alone. */
  public compare(that: Decimal): number {
    const left = this.mantissa * 10n ** that.scale
    const right = that.mantissa * 10n ** this.scale
    return left < right ? -1 : left > right ? 1 : 0
  }

  public isZero(): boolean {
    return this.mantissa === 0n
  }

  /** Format as plain decimal text, retaining fractional trailing zeros. */
  public toString(): string {
    const scale = Number(this.scale)
    const digits = this.mantissa.toString().padStart(scale + 1, '0')
    return scale === 0 ? digits : digits.slice(0, -scale) + '.' + digits.slice(-scale)
  }

  /** Iroha represents Numeric values as strings in JSON. */
  public toJSON(): string {
    return this.toString()
  }
}
