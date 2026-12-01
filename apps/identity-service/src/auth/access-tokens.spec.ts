import { JwtService } from '@nestjs/jwt';

import { ErrorCode } from '@demo/contracts';
import { AccessTokenIssuer, AccessTokenVerifier } from '@demo/platform';

const SECRET = 'a-test-secret';
const OTHER_SECRET = 'a-different-secret';

const subject = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'dana@example.com',
  name: 'Dana Customer',
  role: 'customer',
};

function buildIssuer(secret = SECRET, ttlSeconds = 900): AccessTokenIssuer {
  const jwt = new JwtService({ secret, signOptions: { algorithm: 'HS256' } });
  return new AccessTokenIssuer(jwt, ttlSeconds);
}

function buildVerifier(secret = SECRET): AccessTokenVerifier {
  const jwt = new JwtService({ secret, signOptions: { algorithm: 'HS256' } });
  return new AccessTokenVerifier(jwt);
}

describe('access tokens', () => {
  describe('sign', () => {
    it('issues a token carrying the documented claims', () => {
      const { token } = buildIssuer().sign(subject);
      const claims = new JwtService({ secret: SECRET }).decode(token) as Record<string, unknown>;

      expect(claims.sub).toBe(subject.id);
      expect(claims.email).toBe(subject.email);
      expect(claims.name).toBe(subject.name);
      expect(claims.role).toBe(subject.role);
      expect(typeof claims.iat).toBe('number');
      expect(typeof claims.exp).toBe('number');
      expect(typeof claims.jti).toBe('string');
    });

    it('signs with HS256', () => {
      const { token } = buildIssuer().sign(subject);
      const header = JSON.parse(
        Buffer.from(token.split('.')[0], 'base64url').toString('utf8'),
      ) as { alg: string };

      expect(header.alg).toBe('HS256');
    });

    it('sets the expiry to the configured lifetime', () => {
      const { token, expiresIn } = buildIssuer(SECRET, 900).sign(subject);
      const claims = new JwtService({ secret: SECRET }).decode(token) as {
        iat: number;
        exp: number;
      };

      expect(expiresIn).toBe(900);
      expect(claims.exp - claims.iat).toBe(900);
    });

    it('gives every token its own jti', () => {
      const service = buildIssuer();
      const jti = (token: string): string =>
        (new JwtService({ secret: SECRET }).decode(token) as { jti: string }).jti;

      expect(jti(service.sign(subject).token)).not.toBe(jti(service.sign(subject).token));
    });
  });

  describe('verify', () => {
    it('returns the identity behind a valid token', async () => {
      const { token } = buildIssuer().sign(subject);
      const verified = await buildVerifier().verify(token);

      expect(verified).toEqual({
        userId: subject.id,
        email: subject.email,
        name: subject.name,
        role: subject.role,
      });
    });

    it('rejects a token signed with a different secret', async () => {
      const { token } = buildIssuer(OTHER_SECRET).sign(subject);

      await expect(buildVerifier(SECRET).verify(token)).rejects.toMatchObject({
        response: { code: ErrorCode.UNAUTHENTICATED },
      });
    });

    it('rejects a token whose payload has been tampered with', async () => {
      const { token } = buildIssuer().sign(subject);
      const [header, payload, signature] = token.split('.');

      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        role: string;
      };
      claims.role = 'admin';
      const forged = Buffer.from(JSON.stringify(claims)).toString('base64url');

      await expect(
        buildVerifier().verify(`${header}.${forged}.${signature}`),
      ).rejects.toMatchObject({ response: { code: ErrorCode.UNAUTHENTICATED } });
    });

    it('rejects an expired token with TOKEN_EXPIRED', async () => {
      const jwt = new JwtService({ secret: SECRET });
      const expired = jwt.sign(
        { ...subject, sub: subject.id, jti: 'a-jti' },
        { algorithm: 'HS256', expiresIn: '-1s' },
      );

      await expect(buildVerifier().verify(expired)).rejects.toMatchObject({
        response: { code: ErrorCode.TOKEN_EXPIRED },
      });
    });

    it('rejects an unsigned token', async () => {
      await expect(buildVerifier().verify('not.a.jwt')).rejects.toMatchObject({
        response: { code: ErrorCode.UNAUTHENTICATED },
      });
    });

    it('rejects an algorithm-none token', async () => {
      const payload = Buffer.from(
        JSON.stringify({
          sub: subject.id,
          email: subject.email,
          name: subject.name,
          role: 'admin',
          exp: Math.floor(Date.now() / 1000) + 900,
        }),
      ).toString('base64url');

      await expect(
        buildVerifier().verify(
          `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${payload}.`,
        ),
      ).rejects.toMatchObject({ response: { code: ErrorCode.UNAUTHENTICATED } });
    });
  });
});
