# AI Hypermarket — Production-Grade Refactoring Spec

## 1. Project Vision

Transform a CS5500 course demo into a production-grade AI-powered e-commerce platform featuring:
- 5,000+ SKU product catalog with real-world grocery data
- Two-stage ML recommendation engine (vector recall + weighted re-ranking)
- AI shopping assistant (LangGraph Agent + RAG + guardrails + evaluation)
- Admin dashboard with analytics
- Stripe payment integration with order lifecycle management
- High-concurrency support with Redis caching and distributed locking
- Event-driven async processing with RabbitMQ
- Full CI/CD pipeline deployed on AWS ECS Fargate

---

## 2. Final Architecture

```
                            ┌─────────────────────────┐
                            │       Route 53           │
                            │   (Custom Domain + DNS)  │
                            └────────────┬────────────┘
                                         │
                            ┌────────────▼────────────┐
                            │    ALB (HTTPS :443)      │
                            │  + ACM TLS Certificate   │
                            └─────┬──────────┬────────┘
                                  │          │
                      /api/*      │          │    /*
                 ┌────────────────▼┐    ┌────▼───────────────┐
                 │   Backend (x2)  │    │  Frontend (x2)     │
                 │   Node.js :5001 │    │  Nginx + React SPA │
                 │   (ECS Fargate) │    │  (ECS Fargate)     │
                 └──┬──┬──┬──┬──┬─┘    └────────────────────┘
                    │  │  │  │  │
         ┌──────────┘  │  │  │  └──────────┐
         ▼             ▼  │  ▼             ▼
   ┌──────────┐  ┌──────┐ │ ┌──────┐  ┌──────────┐
   │  Agent   │  │Embed │ │ │Redis │  │RabbitMQ  │
   │  Service │  │Svc   │ │ │Cache │  │(Events)  │
   │ LangGraph│  │bge-m3│ │ │+Lock │  └────┬─────┘
   │  + RAG   │  │:8001 │ │ │:6379 │       │
   │  + Guard │  └──────┘ │ └──────┘       ▼
   │ :8003    │           │          ┌──────────┐
   └────┬─────┘           │          │ Workers  │
        │                 │          │(Consumer)│
        ▼                 │          └──────────┘
   ┌──────────┐           │
   │  Qdrant  │      ┌────▼─────────────┐
   │(Vectors) │      │                  │
   │ :6333    │ ┌────▼──────┐    ┌──────▼──────┐
   └──────────┘ │ PostgreSQL│    │  MongoDB    │
                │ (RDS)     │    │(DocumentDB) │
                │ :5432     │    │ :27017      │
                └───────────┘    └─────────────┘
```

### AI Agent Internal Architecture

```
User message + JWT
        │
        ▼
┌───────────────┐
│  Input Guard  │ ← Prompt injection detection, PII filtering
└───────┬───────┘
        │
        ▼
┌───────────────┐
│  Classifier   │ ← Intent: product_query | action | recommendation | chat
└───────┬───────┘
        │
   ┌────┼────────────────┐
   ▼    ▼                ▼
┌─────┐ ┌──────────┐ ┌────────┐
│ RAG │ │ Tool     │ │ Direct │
│Node │ │ Executor │ │ Chat   │
└──┬──┘ └────┬─────┘ └───┬────┘
   │         │            │
   │    ┌────┴────┐       │
   │    │ Tools:  │       │
   │    │ search  │       │
   │    │ cart    │       │
   │    │ order   │       │
   │    │ reco    │       │
   │    │ store   │       │
   │    └────┬────┘       │
   │         │            │
   └─────────┼────────────┘
             ▼
     ┌───────────────┐
     │  Responder    │ ← LLM generates final response with context
     └───────┬───────┘
             │
             ▼
     ┌───────────────┐
     │ Output Guard  │ ← Hallucination check, product existence validation
     └───────┬───────┘
             │
             ▼
     ┌───────────────┐
     │  LangSmith    │ ← Trace logging: latency, tokens, tool calls, scores
     │  Trace Export  │
     └───────────────┘
             │
             ▼
       Agent Reply
  (text + product cards + actions)
```

### Recommendation Pipeline Architecture

```
User request → GET /api/recommendations
        │
        ▼
┌─────────────────────────────┐
│  Stage 1: Vector Recall     │
│  User profile embedding     │
│  → Qdrant ANN top-100       │
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│  Stage 2: Re-ranking        │
│  Tag overlap   (w=0.30)     │
│  + Embedding   (w=0.25)     │
│  + Collab CF   (w=0.20)     │
│  + Popularity  (w=0.10)     │
│  + Rating      (w=0.10)     │
│  + Freshness   (w=0.05)     │
│  → top-20 final results     │
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│  Explanation Generator      │
│  "Because you browsed..."   │
│  "Customers also bought..." │
└─────────────┬───────────────┘
              │
              ▼
         Response JSON
   [{product, score, reason}]
```

### Service Inventory (11 containers)

| Service | Tech | Port | Purpose |
|---------|------|------|---------|
| **frontend** | React 18 + Nginx | 3000 | SPA + reverse proxy /api |
| **backend** | Node.js + Express | 5001 | REST API, auth, business logic |
| **agent-service** | Python + FastAPI + LangGraph | 8003 | AI chatbot: agent orchestration + RAG + guardrails |
| **embedding-service** | Python + FastAPI + bge-m3 | 8001 | Embedding computation for reco + search |
| **worker** | Node.js | — | RabbitMQ consumer: async order/index/notification events |
| **qdrant** | Qdrant | 6333 | Vector database for RAG + recommendation recall |
| **redis** | Redis 7 | 6379 | Cache + distributed locks + session + user features |
| **rabbitmq** | RabbitMQ 3 | 5672/15672 | Message broker + management UI |
| **postgres** | PostgreSQL 14 | 5432 | Users, orders, inventory, analytics, promotions |
| **mongo** | MongoDB 7 | 27017 | Products, chat history, user activity logs |
| **seed** | Node.js (profile) | — | One-shot DB seeder |

---

## 3. Detailed Phase Breakdown

---

### Phase 1: Data Foundation (2-3 days)

**Goal**: Scale from 84 products to 5,000+ SKUs with realistic data.

#### 1.1 Product Data Expansion

**Data sources**:
- Open Food Facts API (open-source grocery database, 3M+ products)
- Supplement with GPT-4o-mini batch generation for missing fields

**Product schema additions** (MongoDB):
```javascript
{
  // existing fields...
  stock: Number,           // NEW: inventory quantity
  barcode: String,         // NEW: UPC/EAN
  nutritionFacts: {        // NEW: nutritional info
    calories: Number,
    protein: Number,
    fat: Number,
    carbs: Number,
    fiber: Number
  },
  images: [String],        // NEW: array of image URLs
  weight: String,          // NEW: "500g", "1L"
  brand: String,           // NEW: brand name
  embedding: [Number]      // NEW: bge-m3 vector (1024-dim), precomputed
}
```

**Target data distribution**:
| Category | SKU Count |
|----------|-----------|
| Fruits & Vegetables | 600 |
| Dairy & Eggs | 400 |
| Meat & Seafood | 350 |
| Bakery | 300 |
| Beverages | 500 |
| Snacks & Candy | 450 |
| Frozen Foods | 400 |
| Canned & Packaged | 500 |
| Personal Care | 350 |
| Household | 300 |
| Baby & Kids | 200 |
| Organic & Health | 400 |
| International Foods | 250 |
| **Total** | **~5,000** |

#### 1.2 Synthetic User Behavior Data

- 500 synthetic users with varied profiles (dietary preferences, price sensitivity, shopping frequency)
- 50,000+ browsing events (view, search, category browse)
- 15,000+ cart additions
- 8,000+ completed orders with realistic item distributions
- Behavior patterns: weekday vs. weekend, seasonal, brand loyalty

#### 1.3 Inventory System

**PostgreSQL schema additions**:
```sql
CREATE TABLE inventory (
  product_id          VARCHAR(50) PRIMARY KEY,
  stock               INTEGER NOT NULL DEFAULT 0,
  reserved            INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER DEFAULT 10,
  updated_at          TIMESTAMP DEFAULT NOW()
);
```

**Deliverables**:
- [ ] `backend/src/db/seed-products-5k.js` — data generation script
- [ ] Inventory table migration
- [ ] Stock display on product detail page (frontend)

---

### Phase 2: Vector Database + Semantic Search (2 days)

**Goal**: Introduce Qdrant for vector similarity search, powering both recommendation recall and RAG retrieval.

#### 2.1 Qdrant Setup

- Add `qdrant/qdrant` to docker-compose
- Collection: `products` — 1024-dim vectors (bge-m3), payload: product metadata
- Collection: `user_profiles` — user preference embeddings for recommendation recall

#### 2.2 Vector Indexing Pipeline

```
Product created/updated
  → bge-m3 embedding service encodes (name + description + tags)
  → Upsert vector to Qdrant "products" collection
```

- Bulk indexing script for initial 5,000 products
- Incremental update on product CRUD (via RabbitMQ event in Phase 6)

#### 2.3 Semantic Search API

**Endpoint**: `GET /api/products/search?q=healthy+snacks+for+kids&mode=semantic`

Flow:
1. Encode query with bge-m3
2. Qdrant ANN search → top-50 candidate product IDs
3. Fetch full product docs from MongoDB
4. Return ranked results

**Fallback**: If Qdrant is unavailable, fall back to MongoDB text search.

**Deliverables**:
- [ ] Qdrant added to docker-compose
- [ ] `backend/src/db/qdrant.js` — client wrapper
- [ ] `backend/src/scripts/index-products-qdrant.js` — bulk indexing
- [ ] `GET /api/products/search` updated with `mode=semantic`

---

### Phase 3: AI Agent Service + Evaluation (4-6 days)

**Goal**: Production-grade AI agent with RAG, tool calling, guardrails, and automated evaluation pipeline.

#### 3.1 Service Structure

```
agent-service/
├── Dockerfile
├── requirements.txt
├── app.py                        # FastAPI entry point
├── agent/
│   ├── graph.py                  # LangGraph state graph
│   ├── state.py                  # Agent state schema
│   ├── nodes/
│   │   ├── classifier.py         # Intent classification
│   │   ├── rag_retriever.py      # Qdrant retrieval + context assembly
│   │   ├── responder.py          # LLM response generation
│   │   └── tool_executor.py      # Tool dispatch
│   └── tools/
│       ├── search_products.py
│       ├── get_recommendations.py
│       ├── manage_cart.py
│       ├── check_order.py
│       └── store_navigation.py
├── rag/
│   ├── retriever.py              # Qdrant retrieval logic
│   ├── chunking.py               # Product doc chunking strategy
│   ├── reranker.py               # Cross-encoder reranking (optional)
│   └── prompt_templates.py       # System prompts with retrieved context
├── guardrails/
│   ├── input_guard.py            # Prompt injection detection, PII filter
│   ├── output_guard.py           # Hallucination check, product validation
│   └── schemas.py                # Structured output schemas (Pydantic)
├── eval/
│   ├── dataset.json              # 200+ evaluation Q&A pairs
│   ├── run_eval.py               # Automated eval runner
│   ├── metrics.py                # Retrieval + generation metrics
│   └── results/                  # Eval run outputs
├── tracing/
│   └── langsmith_config.py       # LangSmith tracing setup
└── config.py
```

#### 3.2 LangGraph State Machine

**Intent categories**:
| Intent | Example | Route |
|--------|---------|-------|
| product_query | "Do you have gluten-free pasta?" | RAG Node |
| shopping_action | "Add organic milk to my cart" | Tool Exec → manage_cart |
| recommendation | "What should I buy for a BBQ?" | Tool Exec → get_recommendations |
| order_inquiry | "Where is my order?" | Tool Exec → check_order |
| store_navigation | "Where can I find olive oil?" | Tool Exec → store_navigation |
| general_chat | "Hello", "Thanks" | Direct Chat |

#### 3.3 RAG Pipeline (Advanced)

**Retrieval strategy — multi-path recall**:
```
User query: "Do you have organic baby food under $5?"
  │
  ├── Path 1: Dense retrieval
  │   bge-m3 encode → Qdrant ANN search → top-20
  │
  ├── Path 2: Metadata filter
  │   Parse price constraint ($5) + category (baby)
  │   → Qdrant filtered search (payload filter)
  │
  └── Merge + deduplicate → top-10 candidates
      │
      ▼
  Context assembly:
  "Here are matching products from our store:
   1. Organic Baby Spinach Puree - $3.99 - Aisle 12, Shelf B
   2. ..."
      │
      ▼
  GPT-4o-mini generates response with product data
```

**Chunking strategy**:
- Each product = 1 chunk (name + description + tags + price + location)
- Average chunk size: ~150 tokens
- No cross-product splitting needed (products are naturally bounded documents)

#### 3.4 Guardrails

**Input guard** (`guardrails/input_guard.py`):
```python
class InputGuard:
    def check(self, user_message: str) -> GuardResult:
        # 1. Prompt injection detection
        #    - Regex patterns for "ignore previous instructions", "system prompt", etc.
        #    - LLM-based classifier (lightweight, GPT-3.5) for subtle injections
        #
        # 2. PII detection
        #    - Credit card numbers (regex)
        #    - SSN patterns
        #    - Redact before passing to LLM
        #
        # 3. Off-topic filter
        #    - Reject queries completely unrelated to shopping
        #    - "Write me a poem" → "I'm your shopping assistant, how can I help you find products?"
        return GuardResult(safe=True, sanitized_message="...")
```

**Output guard** (`guardrails/output_guard.py`):
```python
class OutputGuard:
    def check(self, response: str, context: dict) -> GuardResult:
        # 1. Hallucination detection
        #    - Verify every product name/price mentioned exists in retrieved context
        #    - Flag responses that reference products not in our catalog
        #
        # 2. Price accuracy
        #    - Cross-check any stated prices against database
        #
        # 3. Structured output validation
        #    - If agent returns product cards, validate product IDs exist
        #
        # 4. Safety check
        #    - No medical/health claims about food products
        return GuardResult(safe=True, response="...")
```

#### 3.5 Evaluation Pipeline

**Evaluation dataset** (`eval/dataset.json`):
- 200+ curated Q&A pairs across all intent categories
- Each entry:
```json
{
  "id": "eval_042",
  "query": "Do you have any gluten-free bread?",
  "intent": "product_query",
  "expected_tool": null,
  "expected_products": ["prod_1234", "prod_5678"],
  "reference_answer": "Yes, we have 3 gluten-free bread options...",
  "metadata": {"category": "Bakery", "dietary": "gluten-free"}
}
```

**Metrics** (`eval/metrics.py`):

| Metric | What It Measures | Target |
|--------|-----------------|--------|
| **Retrieval Precision@K** | % of retrieved products that are relevant | >85% at K=10 |
| **Retrieval Recall@K** | % of relevant products that were retrieved | >90% at K=10 |
| **Answer Faithfulness** | Does the answer only use info from retrieved context? (no hallucination) | >95% |
| **Answer Relevance** | Does the answer address the user's question? | >90% |
| **Tool Selection Accuracy** | Did the agent pick the right tool for the intent? | >95% |
| **Intent Classification F1** | Precision/recall across intent categories | >92% |
| **Guardrail Catch Rate** | % of adversarial inputs correctly blocked | >98% |
| **E2E Latency P95** | Time from user message to agent response | <3s |

**Eval runner** (`eval/run_eval.py`):
```python
# Run full evaluation suite
python eval/run_eval.py --dataset eval/dataset.json --output eval/results/run_001.json

# Output: per-metric scores, per-category breakdown, failure analysis
```

**Integration with Ragas**:
- Use Ragas framework for automated RAG quality metrics (faithfulness, answer relevance, context precision)
- Generate evaluation reports as JSON + markdown summary

#### 3.6 Tracing with LangSmith

- Every agent invocation traced: input → classifier → retrieval → tool calls → response → output guard
- Trace metadata: latency per node, token usage, retrieval scores, tool results
- LangSmith dashboard for:
  - Debugging failed conversations
  - Monitoring latency trends
  - Comparing prompt versions
  - Identifying low-confidence responses

**Environment setup**:
```env
LANGCHAIN_TRACING_V2=true
LANGCHAIN_API_KEY=ls_...
LANGCHAIN_PROJECT=ai-hypermarket-agent
```

#### 3.7 Frontend ChatBot Upgrade

- Render product cards inline in chat (image, name, price, "Add to Cart" button)
- Show "thinking" indicator with stage labels ("Searching products...", "Adding to cart...")
- Display tool actions as UI chips
- Typing animation for response streaming

**Deliverables**:
- [ ] `agent-service/` full implementation (graph, tools, RAG, guardrails)
- [ ] `agent-service/eval/` evaluation pipeline + dataset
- [ ] `agent-service/Dockerfile`
- [ ] LangSmith tracing integration
- [ ] Add to docker-compose
- [ ] Update `backend/src/routes/chat.js` to proxy to agent-service
- [ ] Update `frontend/src/components/common/ChatBot.jsx`

---

### Phase 4: Recommendation Engine Upgrade (2-3 days)

**Goal**: Two-stage retrieval-ranking pipeline with real-time user features.

#### 4.1 Stage 1 — Vector Recall

```
User profile → aggregate recent browsing/purchase embeddings
  → Weighted average into user preference vector
  → Qdrant ANN search "products" collection, top-100 candidates
```

Replace current "get all products then score" with ANN pre-filtering.

#### 4.2 Stage 2 — Weighted Re-ranking

Existing formula ranker operates on 100 candidates instead of full catalog:
```
final_score = w_tag * tag_overlap
            + w_pop * popularity
            + w_rating * rating
            + w_embed * embedding_similarity  (from Qdrant score)
            + w_collab * collaborative_score
            + w_recency * user_recency_boost
```

#### 4.3 Real-time User Features (Redis)

```
Key: user:{userId}:features
Value (Hash):
  - recent_categories: ["Dairy", "Organic", "Snacks"]   (last 20 views)
  - recent_products: ["prod_001", "prod_042", ...]       (last 50 views)
  - price_preference: "mid"                              (avg price band)
  - session_start: 1713200000
```

Updated on every product view/cart/purchase event. Read at recommendation time (sub-1ms from Redis).

#### 4.4 Recommendation Explanation

Each recommendation returns a `reason` field:
- "Based on your recent interest in organic products"
- "Popular in your area"
- "Customers who bought X also bought this"

#### 4.5 Offline Evaluation

Measure recommendation quality with standard IR metrics:
- **Hit Rate@K** (K=10, 20): Did the user interact with a recommended item?
- **NDCG@K**: Quality of ranking order
- **Coverage**: % of catalog that appears in any user's recommendations
- **Diversity**: Intra-list diversity (category spread)

Eval script: `backend/src/recommendation/eval/evaluate.js`

**Deliverables**:
- [ ] `backend/src/recommendation/vectorRecall.js`
- [ ] Update `backend/src/recommendation/ranker.js`
- [ ] `backend/src/recommendation/userFeatures.js` (Redis)
- [ ] `backend/src/recommendation/eval/evaluate.js`
- [ ] Update `GET /api/recommendations` response to include `reason`

---

### Phase 5: Admin Dashboard (3-4 days)

**Goal**: Full admin management system with RBAC and analytics.

#### 5.1 Database Changes

```sql
ALTER TABLE users ADD COLUMN role VARCHAR(20) DEFAULT 'customer';

CREATE TABLE daily_metrics (
  date            DATE PRIMARY KEY,
  total_orders    INTEGER,
  total_revenue   NUMERIC(12,2),
  new_users       INTEGER,
  active_users    INTEGER,
  avg_order_value NUMERIC(8,2)
);
```

#### 5.2 Backend — Admin Routes

```
POST   /api/admin/auth/login              — Admin login (JWT + role check)
GET    /api/admin/dashboard/metrics       — KPI summary
GET    /api/admin/products                — Product list (paginated, filterable)
POST   /api/admin/products                — Create product
PUT    /api/admin/products/:id            — Update product
DELETE /api/admin/products/:id            — Soft delete product
POST   /api/admin/products/bulk           — Bulk import (CSV/JSON)
GET    /api/admin/orders                  — All orders (filterable by status/date)
PATCH  /api/admin/orders/:id/status       — Update order status
GET    /api/admin/users                   — User list
PATCH  /api/admin/users/:id/role          — Change role
PATCH  /api/admin/users/:id/status        — Enable/disable
GET    /api/admin/promotions              — Promo codes
POST   /api/admin/promotions              — Create promo
GET    /api/admin/recommendations/stats   — Pipeline metrics
GET    /api/admin/agent/conversations     — AI agent logs
GET    /api/admin/agent/eval-results      — Latest eval scores
```

#### 5.3 Frontend — Admin Pages

| Page | Key Components |
|------|----------------|
| `/admin` | Dashboard: KPI cards, 7-day trend charts |
| `/admin/products` | DataGrid + search/filter + add/edit modal + bulk import |
| `/admin/orders` | Order list + status tabs + detail drawer + status buttons |
| `/admin/users` | User list + role badges + enable/disable toggle |
| `/admin/promotions` | Promo CRUD + validity dates + usage stats |
| `/admin/ai` | Agent conversation logs + eval scores + pipeline status |

**UI library**: Ant Design (Table, Form, Modal, Charts).

**Deliverables**:
- [ ] `backend/src/middleware/requireAdmin.js`
- [ ] `backend/src/routes/admin.js`
- [ ] `frontend/src/pages/admin/` — 6 admin pages
- [ ] DB migration: role column + daily_metrics table

---

### Phase 6: Redis + RabbitMQ + Stripe (2-3 days)

**Goal**: Caching, distributed locking, async event processing, payment integration.

#### 6.1 Redis

**Caching strategy**:
| Key Pattern | Data | TTL |
|-------------|------|-----|
| `products:featured` | Featured product list | 5 min |
| `products:category:{cat}` | Category listing | 5 min |
| `products:{id}` | Product detail | 10 min |
| `recommendations:{userId}` | Personalized recommendations | 60 sec |
| `user:{userId}:features` | Real-time behavior features | 24 hrs |
| `user:{userId}:session` | Session data | 7 days |

**Distributed locking** (inventory):
```javascript
const lockKey = `lock:product:${productId}`;
const lockValue = uuid();
const acquired = await redis.set(lockKey, lockValue, 'NX', 'EX', 5);
if (!acquired) throw new ConflictError('Product is being purchased');
try {
  await pg.query('UPDATE inventory SET stock = stock - $1 WHERE product_id = $2 AND stock >= $1', [qty, productId]);
} finally {
  await redis.eval(luaReleaseScript, 1, lockKey, lockValue);
}
```

#### 6.2 RabbitMQ

| Exchange | Queue | Events | Consumer Action |
|----------|-------|--------|----------------|
| `order.events` | `order.status` | `order.created`, `order.paid`, `order.shipped` | Update status, send notification |
| `order.events` | `order.analytics` | `order.created` | Update daily_metrics |
| `product.events` | `product.index` | `product.created`, `product.updated` | Re-index Qdrant |
| `user.events` | `user.behavior` | `product.viewed`, `product.carted`, `product.purchased` | Update Redis user features |

Dead letter queue: 3 retries → DLQ for manual inspection.

#### 6.3 Stripe Integration

```
Frontend "Place Order"
  → POST /api/orders (status: pending_payment)
  → Create Stripe Checkout Session
  → Redirect to Stripe hosted payment page
  → Stripe webhook → POST /api/webhooks/stripe
  → Verify signature → update order to "paid"
  → Publish "order.paid" → RabbitMQ
  → Worker: update inventory, send confirmation
```

**Order lifecycle**: `pending_payment → paid → processing → shipped → delivered`

**Deliverables**:
- [ ] Redis, RabbitMQ, worker added to docker-compose
- [ ] `backend/src/db/redis.js`, `backend/src/middleware/cache.js`
- [ ] `backend/src/services/inventoryLock.js`
- [ ] `backend/src/services/rabbitmq.js` + `backend/src/workers/eventConsumer.js`
- [ ] `backend/src/routes/webhooks.js` (Stripe)
- [ ] Update orders route + frontend checkout flow

---

### Phase 7: CI/CD + AWS Deployment (2-3 days)

**Goal**: Automated pipeline from commit to production.

#### 7.1 GitHub Actions

**`.github/workflows/ci.yml`** (on PR): lint → test → Docker build check
**`.github/workflows/deploy.yml`** (on push to main): build → push ECR → update ECS

#### 7.2 AWS Services

| AWS Service | Purpose |
|-------------|---------|
| **ECS Fargate** | Container orchestration (min 2 tasks per service, auto-scale) |
| **ALB** | Load balancing + HTTPS termination |
| **RDS PostgreSQL** | Managed DB, Multi-AZ |
| **DocumentDB** | MongoDB-compatible managed DB |
| **ElastiCache Redis** | Managed Redis |
| **Amazon MQ** | Managed RabbitMQ |
| **ECR** | Container registry |
| **Route 53** | Custom domain |
| **ACM** | TLS certificate |
| **S3** | Product images |
| **CloudWatch** | Logs + metrics + alarms |

**Deliverables**:
- [ ] `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
- [ ] `infra/ecs-task-definitions/`
- [ ] Architecture diagram (PNG in README)

---

### Phase 8: Quality & Observability (2 days)

**Goal**: Production-grade engineering standards.

#### 8.1 Structured Logging
- **Pino** with JSON output + request ID propagation

#### 8.2 API Documentation
- **Swagger/OpenAPI** at `GET /api/docs`

#### 8.3 Testing
| Layer | Tool | Target |
|-------|------|--------|
| Unit | Jest | Ranker, auth, inventory lock |
| Integration | Supertest | All routes against test DB |
| Component | React Testing Library | Key pages + ChatBot |
| E2E | Playwright | Login → search → cart → checkout |
| Load | k6 | 1000 concurrent, measure P95 |

#### 8.4 Security
- `helmet`, `express-rate-limit`, `zod` validation, CORS whitelist

#### 8.5 Observability
- Prometheus metrics at `GET /api/metrics`
- Grafana dashboard (optional, docker-compose dev)

**Deliverables**:
- [ ] Pino logging, Swagger, security middleware
- [ ] Test suites + k6 load test script
- [ ] Prometheus endpoint

---

## 4. Technology Summary

| Category | Technologies |
|----------|-------------|
| **Languages** | JavaScript, Python, SQL |
| **Frontend** | React 18, Ant Design, Axios, React Router v6 |
| **Backend** | Node.js, Express, JWT, Pino, Zod, Swagger |
| **AI/ML** | LangGraph, LangChain, OpenAI API (GPT-4o-mini), BAAI/bge-m3, RAG |
| **AI Quality** | Ragas (eval), LangSmith (tracing), Guardrails (I/O validation) |
| **Databases** | PostgreSQL 14, MongoDB 7, Redis 7, Qdrant (vector DB) |
| **Messaging** | RabbitMQ (AMQP), dead-letter queues |
| **Payment** | Stripe Checkout + Webhooks |
| **DevOps** | Docker, Docker Compose, GitHub Actions CI/CD |
| **Cloud** | AWS ECS Fargate, ALB, RDS, DocumentDB, ElastiCache, S3, Route 53, CloudWatch |
| **Testing** | Jest, Supertest, React Testing Library, Playwright, k6 |
| **Observability** | Pino (structured logging), Prometheus, Grafana |

---

## 5. Timeline

| Phase | Content | Duration |
|-------|---------|----------|
| 1 | Data expansion (5K+ products, synthetic users, inventory) | 2-3 days |
| 2 | Qdrant + semantic search | 2 days |
| 3 | AI Agent (LangGraph + RAG + guardrails + eval pipeline) | 4-6 days |
| 4 | Recommendation upgrade (vector recall + re-rank + eval) | 2-3 days |
| 5 | Admin dashboard (RBAC + analytics + AI monitoring) | 3-4 days |
| 6 | Redis + RabbitMQ + Stripe | 2-3 days |
| 7 | CI/CD + AWS deployment | 2-3 days |
| 8 | Testing + observability + security | 2 days |
| | **Total** | **~22-28 days** |
