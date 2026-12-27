/** Flat measurements of a top, in inches, the way resale sellers list them. */
export type Measurements = {
  pitToPit: number
  shoulder: number
  length: number
}

// Hand measuring fabric isn't more precise than this, so don't pretend it is.
const ROUND_TO_IN = 0.5

/**
 * Describes how a listing differs from a top you own, one line per measurement.
 * Leave shoulders out for a tank next to a tee: straps are always narrower than
 * sleeve seams, so the difference says nothing about fit.
 */
export function describeFit(listing: Measurements, mine: Measurements, includeShoulders: boolean): string[] {
  const lines = [
    describe(listing.pitToPit - mine.pitToPit, "wider", "narrower", "Same width"),
    describe(listing.length - mine.length, "longer", "shorter", "Same length")
  ]
  if (includeShoulders) {
    lines.push(
      describe(listing.shoulder - mine.shoulder, "wider shoulders", "narrower shoulders", "Same shoulders")
    )
  }
  return lines
}

function describe(differenceIn: number, more: string, less: string, same: string): string {
  const rounded = Math.round(Math.abs(differenceIn) / ROUND_TO_IN) * ROUND_TO_IN
  if (rounded === 0) {
    return same
  }
  return `${rounded} in ${differenceIn > 0 ? more : less}`
}
