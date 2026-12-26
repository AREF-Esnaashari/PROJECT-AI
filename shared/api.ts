export type HealthSuccessResponse = {
  status: 'ok';
  database: 'ok';
  schemaVersion: string;
};

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    fields?: Record<string, string>;
  };
};

export type HealthErrorResponse = {
  status: 'unavailable';
  error: ApiErrorBody['error'];
};

export type HealthResponse = HealthSuccessResponse | HealthErrorResponse;
