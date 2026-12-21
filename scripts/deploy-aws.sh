#!/usr/bin/env bash
# Deploy TokenTrim to AWS Lambda (container image + Function URL) via the
# AWS Lambda Web Adapter. Requires: pnpm, docker, awscli v2, and an existing
# ECR repository + Lambda function (see README "Deploy" for one-time setup).
#
# Usage:
#   NEXT_PUBLIC_SITE_URL=https://<your-function-url> ./scripts/deploy-aws.sh
set -euo pipefail

: "${NEXT_PUBLIC_SITE_URL:?Set NEXT_PUBLIC_SITE_URL to the public origin, e.g. https://<id>.lambda-url.ap-south-1.on.aws}"

AWS_REGION="${AWS_REGION:-ap-south-1}"
AWS_ACCOUNT_ID="${AWS_ACCOUNT_ID:-$(aws sts get-caller-identity --query Account --output text)}"
ECR_REPO="${ECR_REPO:-tokentrim}"
LAMBDA_NAME="${LAMBDA_NAME:-tokentrim}"
IMAGE_TAG="${IMAGE_TAG:-$(date -u +%Y%m%d%H%M%S)}"
REGISTRY="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
IMAGE_URI="${REGISTRY}/${ECR_REPO}:${IMAGE_TAG}"

export NEXT_PUBLIC_SITE_URL

echo "==> Building Next.js standalone output for ${NEXT_PUBLIC_SITE_URL}"
pnpm build

echo "==> Building and pushing ${IMAGE_URI}"
docker build -t "${IMAGE_URI}" .
aws ecr get-login-password --region "${AWS_REGION}" |
  docker login --username AWS --password-stdin "${REGISTRY}" >/dev/null
docker push "${IMAGE_URI}" >/dev/null

echo "==> Updating Lambda function ${LAMBDA_NAME}"
aws lambda update-function-code \
  --region "${AWS_REGION}" \
  --function-name "${LAMBDA_NAME}" \
  --image-uri "${IMAGE_URI}" \
  --query 'LastUpdateStatus' --output text
aws lambda wait function-updated --region "${AWS_REGION}" --function-name "${LAMBDA_NAME}"

echo "==> Updating runtime environment"
# Preserve secrets already configured on the function; only refresh the public URL.
CURRENT_ENV=$(aws lambda get-function-configuration \
  --region "${AWS_REGION}" --function-name "${LAMBDA_NAME}" \
  --query 'Environment.Variables' --output json)
UPDATED_ENV=$(CURRENT_ENV="${CURRENT_ENV}" NEXT_PUBLIC_SITE_URL="${NEXT_PUBLIC_SITE_URL}" python3 - <<'PY'
import json, os
env = json.loads(os.environ.get("CURRENT_ENV") or "{}")
env.update({
    "NODE_ENV": "production",
    "PORT": "3000",
    "AWS_LWA_PORT": "3000",
    "NEXT_PUBLIC_SITE_URL": os.environ["NEXT_PUBLIC_SITE_URL"],
})
print(json.dumps(env))
PY
)
ENVIRONMENT_JSON=$(UPDATED_ENV="${UPDATED_ENV}" python3 - <<'PY'
import json, os
print(json.dumps({"Variables": json.loads(os.environ["UPDATED_ENV"])}))
PY
)
aws lambda update-function-configuration \
  --region "${AWS_REGION}" \
  --function-name "${LAMBDA_NAME}" \
  --environment "${ENVIRONMENT_JSON}" \
  --query 'LastUpdateStatus' --output text >/dev/null
aws lambda wait function-updated --region "${AWS_REGION}" --function-name "${LAMBDA_NAME}"

echo "==> Live at ${NEXT_PUBLIC_SITE_URL%/}/ (image ${IMAGE_TAG})"
