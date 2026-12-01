import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

/**
 * A valid bcrypt digest of a value nobody knows.
 *
 * Comparing a password against it takes the same time as comparing it against
 * a real hash, so a sign-in attempt for an address that does not exist takes
 * as long as one for an address that does.
 */
const DUMMY_HASH = '$2a$12$mkzqrY4kK4SWRc3rVdSSG./BYcM2p9yhQ8DxjEG8MpLydupTOz7NG';

/**
 * Decides whether a password matches a stored hash.
 *
 * One responsibility, and nothing else: it does not look a customer up, and
 * it does not know what happens when the answer is yes.
 */
@Injectable()
export class CredentialsService {
  /**
   * Checks a password against the hash stored for the account.
   *
   * When there is no account, the hash is null. The comparison still runs,
   * against a hash of nothing, so the two cases take the same time. The
   * answer is false either way.
   */
  async check(password: string, hash: string | null): Promise<boolean> {
    const matches = await bcrypt.compare(password, hash ?? DUMMY_HASH);
    return hash !== null && matches;
  }

  /** Hashes a password with the configured cost factor. */
  async hash(password: string, rounds: number): Promise<string> {
    return bcrypt.hash(password, rounds);
  }
}
