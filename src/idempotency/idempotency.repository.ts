import { HttpStatus, Injectable } from "@nestjs/common";
import { ApiException } from "../common/errors/api.exception";
import { ErrorCode } from "../common/errors/error-codes";
import { type Queryable } from "../database/database.service";

export type ClaimResult<T> = { claimed: true } | { claimed: false; response: T };

@Injectable()
export class IdempotencyRepository {
  /*
   * A concurrent request holding the same uncommitted key makes this INSERT wait
   * on the primary key until that transaction ends, so the loser either replays
   * the committed response or claims the key after a rollback.
   */
  async claim<T>(
    client: Queryable,
    userId: string,
    key: string,
    requestHash: string,
  ): Promise<ClaimResult<T>> {
    const inserted = await client.query(
      `INSERT INTO idempotency_keys (user_id, key, request_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, key) DO NOTHING`,
      [userId, key, requestHash],
    );
    if (inserted.rowCount === 1) return { claimed: true };

    const { rows } = await client.query<{ request_hash: string; response_body: T }>(
      "SELECT request_hash, response_body FROM idempotency_keys WHERE user_id = $1 AND key = $2",
      [userId, key],
    );
    const existing = rows[0];
    if (existing.request_hash !== requestHash) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        ErrorCode.IdempotencyKeyReused,
        "Idempotency-Key was already used with a different request body",
      );
    }
    return { claimed: false, response: existing.response_body };
  }

  async complete(client: Queryable, userId: string, key: string, response: unknown): Promise<void> {
    await client.query(
      "UPDATE idempotency_keys SET response_body = $3 WHERE user_id = $1 AND key = $2",
      [userId, key, JSON.stringify(response)],
    );
  }
}
