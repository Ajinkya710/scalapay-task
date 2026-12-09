import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';

const MAX_ID = 4_294_967_295; // INT UNSIGNED

/**
 * A path id: a whole number from 1 to 4294967295, the same rule as ids in
 * bodies (E1). Anything else ("abc", "1.5", "0", "-1", too large) → 400.
 * Nest's ParseIntPipe alone would accept 0, negatives and out-of-range values.
 */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, number> {
  transform(value: string): number {
    const id = /^\d+$/.test(value) ? Number(value) : Number.NaN;
    if (!Number.isSafeInteger(id) || id < 1 || id > MAX_ID) {
      throw new BadRequestException(
        `id must be an integer from 1 to ${MAX_ID}`,
      );
    }
    return id;
  }
}
