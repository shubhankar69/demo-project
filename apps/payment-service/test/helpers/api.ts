import request from 'supertest';

/** The parts of a supertest response the end-to-end tests assert on. */
export interface ApiResponse {
  body: any;
  status: number;
  headers: Record<string, string>;
  text: string;
}

/** A supertest request, with the `expect()` method typed. */
export interface ApiRequest {
  get(path: string): ApiRequest;
  post(path: string): ApiRequest;
  patch(path: string): ApiRequest;
  put(path: string): ApiRequest;
  delete(path: string): ApiRequest;
  set(header: string, value: string): ApiRequest;
  send(body: unknown): ApiRequest;
  query(params: Record<string, unknown>): ApiRequest;
  expect(status: number): Promise<ApiResponse>;
  expect(status: number, body: unknown): Promise<ApiResponse>;
}

/**
 * supertest's own types leave the `expect()` method off the object an agent
 * returns, even though it is there at runtime. This wrapper puts it back and
 * gives the response a shape the tests can assert on.
 *
 *   await api(server).get('/health').expect(200);
 */
export function api(app: unknown): ApiRequest {
  return request(app as never) as unknown as ApiRequest;
}
