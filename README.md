# Bubble

[Live app](https://bubble-chat.up.railway.app/) · [Try demo](https://bubble-chat.up.railway.app/try) · [Backend](https://github.com/ACCbubble/bubble-backend)

Bubble is a group chat that helps friends plan events without losing decisions in the conversation. Try the full app in a private, pre-seeded chat with a temporary account.

- Group and event chats, message replies and private messages
- Polls, RSVP tracking and a shared event checklist
- AI-assisted planning with event-scoped conversation memory
- Live updates and responsive desktop/mobile layouts

**Stack:** React, TypeScript, Vite, TanStack Query, Fastify, Prisma and PostgreSQL.

## Run locally

```sh
npm ci
npm run dev
```

Start the [backend](https://github.com/ACCbubble/bubble-backend) first and point `VITE_API_BASE_URL` to it (default: `http://localhost:3000`). Use `npm run build` for a production bundle and `npm run lint` to check the frontend.

The Railway deployment uses [deploy/railway-frontend](https://github.com/ACCbubble/bubble/tree/deploy/railway-frontend). The backend README covers the API and database setup.
