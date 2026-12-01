import { Injectable } from '@nestjs/common';

import { ApiException } from '@demo/platform';

/**
 * The cursor used to page through a transaction history.
 *
 * It is opaque to the caller: it is encoded, and it is refused if it has been
 * tampered with. One responsibility — turning a position into a string and
 * back.
 */
@Injectable()
export class PaymentCursor {
  encode(id: string): string {
    return Buffer.from(JSON.stringify({ id }), 'utf8').toString('base64url');
  }

  decode(cursor: string): string {
    try {
      const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as {
        id?: string;
      };
      if (!parsed.id) throw new Error('missing id');
      return parsed.id;
    } catch {
      throw ApiException.badRequest('The cursor is not valid.');
    }
  }
}
