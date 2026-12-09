#!/usr/bin/env bash
# Builds the app for whoatemypaycheck.com and deploys it to the wamp-production
# stack (infra/site.yaml). Run it from a clean checkout of what you mean to ship.
#
#   scripts/deploy-production.sh <aws-profile>
#
# The profile has no default, so a deploy never goes to whichever account the
# default profile happens to reach.
set -euo pipefail

profile="${1:?name the AWS profile for the account that holds wamp-production}"
stack=wamp-production
region=us-east-1

if [ -n "$(git status --porcelain)" ]; then
  echo "The checkout has uncommitted changes: deploy a clean one." >&2
  exit 1
fi

output() {
  aws cloudformation describe-stacks --region "$region" --profile "$profile" --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
bucket=$(output BucketName)
distribution=$(output DistributionId)
: "${bucket:?the stack has no BucketName output}"
: "${distribution:?the stack has no DistributionId output}"

# Production's own build: CI's dist-staging names staging in its link previews
unset SITE_URL
npm run build

# As CI deploys staging: hashed assets are kept for good and the rest revalidated.
# Nothing is deleted, so a page opened before the deploy still loads its chunks.
aws s3 sync dist/assets "s3://$bucket/assets" --profile "$profile" \
  --cache-control 'public, max-age=31536000, immutable'
aws s3 cp dist "s3://$bucket" --recursive --exclude 'assets/*' --profile "$profile" \
  --cache-control 'public, max-age=0, must-revalidate'
aws cloudfront create-invalidation --distribution-id "$distribution" --paths '/*' \
  --profile "$profile" --query Invalidation.Id --output text

echo "Deployed $(git describe --tags --always) to $stack."
