FROM node:26-slim AS build
ARG APP
# Node 25+ images no longer ship corepack.
RUN npm install -g pnpm@10.28.1
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile && pnpm turbo run build --filter=@open-lms/${APP}...

FROM node:26-slim
ARG APP
WORKDIR /app
COPY --from=build /repo/apps/${APP}/.next/standalone ./
COPY --from=build /repo/apps/${APP}/.next/static ./apps/${APP}/.next/static
COPY --from=build /repo/apps/${APP}/public ./apps/${APP}/public
ENV APP=${APP}
USER node
# `exec` makes sure that Node gets the signal to stop, and not a shell in front of it.
CMD exec node apps/${APP}/server.js
