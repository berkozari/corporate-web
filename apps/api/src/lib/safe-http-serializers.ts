export const safeHttpSerializers = {
  req(request: { id?: unknown; method?: string }) {
    return {
      id: request.id,
      method: request.method,
    };
  },

  res(response: { statusCode?: number }) {
    return {
      statusCode: response.statusCode,
    };
  },

  err() {
    return {
      type: "Error",
    };
  },
};
