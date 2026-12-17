import { stringify } from 'yaml';

/**
 * Bundled sample case for the fictional Ledgerline API.
 * Clearly sample data: it exists to demonstrate every verdict level in the studio.
 */

const baseDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Ledgerline API',
    version: '1.4.2',
    description: 'Invoicing and payments API for growing finance teams.',
  },
  servers: [{ url: 'https://api.ledgerline.example/v1', description: 'Production' }],
  tags: [{ name: 'invoices', description: 'Create and manage invoices' }, { name: 'customers' }],
  paths: {
    '/invoices': {
      get: {
        operationId: 'listInvoices',
        summary: 'List invoices',
        tags: ['invoices'],
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            required: false,
            schema: { type: 'string', enum: ['draft', 'open', 'paid', 'void'] },
          },
          {
            name: 'limit',
            in: 'query',
            required: false,
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
          },
        ],
        responses: {
          '200': {
            description: 'A page of invoices',
            headers: {
              'X-Request-Id': { schema: { type: 'string' } },
              'X-Total-Count': { schema: { type: 'integer', minimum: 0 } },
            },
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/InvoiceList' } },
            },
          },
          '401': { description: 'Missing or invalid token', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
          '429': { description: 'Rate limit exceeded', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
      post: {
        operationId: 'createInvoice',
        summary: 'Create an invoice',
        tags: ['invoices'],
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/InvoiceInput' } } },
        },
        responses: {
          '201': {
            description: 'Invoice created',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
          },
          '422': {
            description: 'Validation failed',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
          },
        },
      },
    },
    '/invoices/{invoiceId}': {
      parameters: [
        { name: 'invoiceId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      get: {
        operationId: 'getInvoice',
        summary: 'Get an invoice',
        tags: ['invoices'],
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'The requested invoice',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
          },
          '404': {
            description: 'Invoice not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
          },
        },
      },
      delete: {
        operationId: 'voidInvoice',
        summary: 'Void an invoice',
        tags: ['invoices'],
        security: [{ bearerAuth: [] }],
        responses: {
          '204': { description: 'Invoice voided' },
          '404': {
            description: 'Invoice not found',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
          },
        },
      },
    },
    '/customers': {
      get: {
        operationId: 'listCustomers',
        summary: 'List customers',
        tags: ['customers'],
        security: [{ bearerAuth: [] }],
        responses: {
          '200': {
            description: 'Customers for the current account',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/Customer' } },
              },
            },
          },
          '401': {
            description: 'Missing or invalid token',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
          },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      LineItem: {
        type: 'object',
        required: ['description', 'quantity', 'unit_price_cents'],
        properties: {
          description: { type: 'string', maxLength: 200 },
          quantity: { type: 'integer', minimum: 1 },
          unit_price_cents: { type: 'integer', minimum: 0 },
        },
      },
      Customer: {
        type: 'object',
        required: ['id', 'name', 'email'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
        },
      },
      InvoiceStatus: {
        type: 'string',
        enum: ['draft', 'open', 'paid', 'void'],
      },
      Invoice: {
        type: 'object',
        required: ['id', 'status', 'total_cents', 'currency', 'customer', 'line_items', 'created_at'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          status: { $ref: '#/components/schemas/InvoiceStatus' },
          total_cents: { type: 'integer', minimum: 0 },
          currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
          customer: { $ref: '#/components/schemas/Customer' },
          line_items: {
            type: 'array',
            minItems: 1,
            items: { $ref: '#/components/schemas/LineItem' },
          },
          created_at: { type: 'string', format: 'date-time' },
          memo: { type: 'string', nullable: true },
        },
      },
      InvoiceInput: {
        type: 'object',
        required: ['customer_id', 'currency', 'line_items'],
        properties: {
          customer_id: { type: 'string', format: 'uuid' },
          currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
          line_items: {
            type: 'array',
            minItems: 1,
            maxItems: 100,
            items: { $ref: '#/components/schemas/LineItem' },
          },
          memo: { type: 'string', maxLength: 500 },
        },
      },
      InvoiceList: {
        type: 'object',
        required: ['data', 'has_more'],
        properties: {
          data: { type: 'array', items: { $ref: '#/components/schemas/Invoice' } },
          has_more: { type: 'boolean' },
        },
      },
      ErrorResponse: {
        type: 'object',
        required: ['code', 'message'],
        properties: {
          code: { type: 'string' },
          message: { type: 'string' },
        },
      },
    },
  },
} as const;

const headDocument: Record<string, unknown> = structuredClone(baseDocument) as unknown as Record<string, unknown>;
const headInfo = headDocument.info as Record<string, unknown>;
headInfo.version = '1.5.0';
headInfo.description = 'Invoicing, payments, and credit management API for finance teams.';
(headDocument.tags as Array<Record<string, unknown>>).push({
  name: 'credit-notes',
  description: 'Issue credit notes against invoices',
});

const headComponents = headDocument.components as {
  securitySchemes: Record<string, unknown>;
  schemas: Record<string, Record<string, unknown>>;
};
headComponents.securitySchemes.oauth2 = {
  type: 'oauth2',
  description: 'Machine-to-machine access for finance integrations',
  flows: {
    clientCredentials: {
      tokenUrl: 'https://auth.ledgerline.example/oauth/token',
      scopes: { 'credit-notes:write': 'Create credit notes' },
    },
  },
};

const headSchemas = headComponents.schemas;
headSchemas.LineItem = {
  type: 'object',
  required: ['description', 'quantity'],
  properties: {
    description: { type: 'string', maxLength: 200 },
    quantity: { type: 'integer', minimum: 1 },
    unit_price_cents: { type: 'integer', minimum: 0 },
  },
};
headSchemas.InvoiceStatus = {
  type: 'string',
  enum: ['draft', 'open', 'paid', 'void', 'overdue'],
};
headSchemas.Invoice = {
  type: 'object',
  required: ['id', 'status', 'currency', 'customer', 'line_items', 'created_at'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    status: { $ref: '#/components/schemas/InvoiceStatus' },
    amount_due_cents: { type: 'integer', minimum: 0 },
    currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
    customer: { $ref: '#/components/schemas/Customer' },
    line_items: { type: 'array', minItems: 1, items: { $ref: '#/components/schemas/LineItem' } },
    created_at: { type: 'string', format: 'date-time' },
    memo: { type: 'string', nullable: true },
  },
};
headSchemas.InvoiceInput = {
  type: 'object',
  required: ['customer_id', 'currency', 'line_items', 'due_date'],
  properties: {
    customer_id: { type: 'string', format: 'uuid' },
    currency: { type: 'string', enum: ['USD', 'EUR'] },
    due_date: { type: 'string', format: 'date' },
    line_items: {
      type: 'array',
      minItems: 1,
      maxItems: 50,
      items: { $ref: '#/components/schemas/LineItem' },
    },
    memo: { type: 'string', maxLength: 500 },
  },
};
headSchemas.CreditNoteInput = {
  type: 'object',
  required: ['invoice_id', 'amount_cents', 'currency'],
  properties: {
    invoice_id: { type: 'string', format: 'uuid' },
    amount_cents: { type: 'integer', minimum: 1 },
    currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
    reason: { type: 'string', maxLength: 300 },
  },
};
headSchemas.CreditNote = {
  type: 'object',
  required: ['id', 'invoice_id', 'amount_cents', 'currency', 'created_at'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    invoice_id: { type: 'string', format: 'uuid' },
    amount_cents: { type: 'integer', minimum: 1 },
    currency: { type: 'string', enum: ['USD', 'EUR', 'GBP'] },
    created_at: { type: 'string', format: 'date-time' },
  },
};

const headPaths = headDocument.paths as Record<string, Record<string, unknown>>;
const listInvoices = (headPaths['/invoices'] as Record<string, Record<string, unknown>>).get as Record<string, unknown>;
const listParams = listInvoices.parameters as Array<Record<string, unknown>>;
const headLimit = listParams.find((param) => param.name === 'limit') as Record<string, unknown>;
headLimit.schema = { type: 'integer', minimum: 1, maximum: 50, default: 25 };
const headStatus = listParams.find((param) => param.name === 'status') as Record<string, unknown>;
headStatus.schema = { type: 'string', enum: ['draft', 'open', 'paid', 'void', 'overdue'] };
listParams.push({ name: 'cursor', in: 'query', required: false, schema: { type: 'string' } });
listParams.push({ name: 'region', in: 'query', required: true, schema: { type: 'string', enum: ['eu', 'us'] } });
const listResponses = listInvoices.responses as Record<string, Record<string, unknown>>;
const listOk = listResponses['200'];
if (listOk) (listOk.headers as Record<string, unknown>)['X-Next-Cursor'] = { schema: { type: 'string' } };

const createInvoice = (headPaths['/invoices'] as Record<string, Record<string, unknown>>).post as Record<string, unknown>;
const createResponses = createInvoice.responses as Record<string, Record<string, unknown>>;
createResponses['409'] = {
  description: 'An invoice with this idempotency key already exists',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
};

delete (headPaths['/invoices/{invoiceId}'] as Record<string, unknown>).delete;

(headPaths['/invoices/{invoiceId}'] as Record<string, Record<string, unknown>>).post = {
  operationId: 'voidInvoiceV2',
  summary: 'Void an invoice',
  description: 'Replaces DELETE /invoices/{invoiceId}. Keeps the audit trail.',
  tags: ['invoices'],
  security: [{ bearerAuth: [] }],
  responses: {
    '200': {
      description: 'The voided invoice',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
    },
    '404': {
      description: 'Invoice not found',
      content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
    },
  },
};

headPaths['/credit-notes'] = {
  post: {
    operationId: 'createCreditNote',
    summary: 'Issue a credit note',
    tags: ['credit-notes'],
    security: [{ bearerAuth: [] }, { oauth2: ['credit-notes:write'] }],
    requestBody: {
      required: true,
      content: { 'application/json': { schema: { $ref: '#/components/schemas/CreditNoteInput' } } },
    },
    responses: {
      '201': {
        description: 'Credit note issued',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/CreditNote' } } },
      },
      '422': {
        description: 'Validation failed',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
      },
    },
  },
};

export const DEMO_BASE_SPEC = stringify(baseDocument, { lineWidth: 100 });
export const DEMO_HEAD_SPEC = stringify(headDocument, { lineWidth: 100 });

export const DEMO_FILES = {
  baseName: 'ledgerline-1.4.2.yaml',
  headName: 'ledgerline-1.5.0.yaml',
} as const;
