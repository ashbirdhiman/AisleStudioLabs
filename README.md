# AisleStudioLabs

AI retail experience platform that turns Shopify catalog data into an interactive 3D showroom.

## Project Overview

AisleStudioLabs started as a hackathon idea. The goal was simple: make online shopping feel more like walking through a real store instead of scrolling endless product grids.

To make that happen, I combined:

- Angular 21 frontend dashboard for setup, product sync, layout generation, and preview
- Three.js showroom renderer for the immersive in-browser experience
- Spring Boot backend APIs for Shopify sync, showroom configuration, and layout decisions

## Repository Structure

```text
AisleStudioLabs/
	README.md
	frontend/ai-store/                 # Angular + Three.js client
	spring-backend/                    # Spring Boot API server
	pom.xml                            # Root archetype metadata (not main runtime module)
```

## What This Project Does

1. Connects to a Shopify store and syncs products.
2. Builds showroom metadata like brand palette, tagline, and featured items.
3. Generates layout rationale and product placement plans.
4. Renders an interactive 3D showroom in the browser.

## Tech Stack

### Frontend

- Angular 21 (standalone components)
- TypeScript 5.9
- Three.js + OrbitControls for 3D rendering
- RxJS for async data flow
- ColorThief for palette extraction from brand assets

### Backend

- Java 21
- Spring Boot 4.0.3 (WebMVC)
- Jackson for JSON processing
- REST client integration for AI-powered enrichment
- Shopify Admin API integration

## Key API Endpoints

Base URL (local): `http://localhost:8080`

### Shopify Sync

- `POST /api/v1/shopify/sync`
- `GET /api/v1/shopify/products`

### Showroom Intelligence

- `GET /api/v1/showroom/config`
- `POST /api/v1/showroom/layout-rationale`
- `POST /api/v1/showroom/render-plan`

### Health Check

- `GET /api/V1`

## Local Setup

### 1. Prerequisites

- Node.js 20+
- npm 11+
- Java 21
- Maven 3.9+

### 2. Backend Setup (Spring Boot)

From `spring-backend/`:

```bash
mvn spring-boot:run
```

Recommended environment variables:

- `OPENAI_API_KEY`
- `LOGO_DEV_PUBLIC_KEY`

And in `spring-backend/src/main/resources/application.properties`:

- `shopify.shop-domain`
- `shopify.admin-api-token`
- optional: `shopify.product-sync-limit`

### 3. Frontend Setup (Angular)

From `frontend/ai-store/`:

```bash
npm install
npm start
```

The app runs at `http://localhost:4200` and calls backend APIs at `http://localhost:8080`.

### 4. Build Commands

### Frontend

```bash
npm run build
npm test
```

### Backend

```bash
mvn clean package
mvn test
```

## Build Story: How I Built This

I built this project in three layers: data, logic, and experience.

### Step 1: Data Connectivity

I started with Shopify sync first because I wanted real product data from day one. I avoided hard-coded demo products and made the backend cache synced data behind clean endpoints. That gave me a stable base to build the rest of the app.

### Step 2: AI and Layout Logic

Then I added services that turn raw product lists into showroom decisions:

- store branding metadata
- layout rationale decisions
- render placements by zone and priority

I also made sure every AI path had a fallback. If external services are unavailable, the app still returns usable showroom output.

### Step 3: Immersive Experience

Finally, I connected the dashboard flow to the Three.js scene engine. The experience is intentionally step by step:

1. Connect store
2. Generate layout
3. Render showroom

That sequence made the workflow easier to debug and easier to explain during demos.

## What I Learned

1. Data contracts matter more than visuals in the early stage.
2. Fallback-first design is critical when AI features are involved.
3. 3D quality comes from many small details, not just fancy models.
4. Explainability helps users trust AI-generated decisions.

## Challenges I Faced

1. Keeping async steps in sync without stale UI states.
2. Balancing visual quality and browser performance in 3D.
3. Handling missing or inconsistent Shopify metadata gracefully.
4. Moving quickly in a hackathon while keeping APIs clean.

## Current Status

- End-to-end local workflow works: Shopify sync -> layout generation -> 3D preview.
- Backend supports no-product and no-AI-key fallback behavior.
- Frontend has a guided setup dashboard and interactive showroom scene.

## Next Improvements

1. Add persistent storage for synced products and generated layouts.
2. Add full observability (structured logs, tracing, metrics).
3. Harden API error taxonomy and retry strategy.
4. Add end-to-end tests across dashboard and render-plan flows.

## License

Hackathon prototype. Add a formal license before production or public distribution.
