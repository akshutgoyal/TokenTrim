# syntax=docker/dockerfile:1

# TokenTrim production image.
# Next.js is built on the host/CI (`pnpm build`) with `output: "standalone"`,
# so this image only assembles the standalone server plus static assets.
# The AWS Lambda Web Adapter lets the ordinary `next start` server run behind
# an AWS Lambda Function URL (or any container host) without code changes.
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    AWS_LWA_PORT=3000

COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter

COPY .next/standalone ./
COPY .next/static ./.next/static
COPY public ./public

EXPOSE 3000

CMD ["node", "server.js"]
