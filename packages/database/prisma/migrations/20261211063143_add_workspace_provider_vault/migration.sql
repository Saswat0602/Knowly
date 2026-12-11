-- CreateTable
CREATE TABLE "workspace_provider_configs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "base_url" TEXT,
    "encrypted_api_key" TEXT,
    "iv" TEXT,
    "auth_tag" TEXT,
    "masked_key" TEXT,
    "monthly_budget_usd" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspace_provider_configs_organization_id_key" ON "workspace_provider_configs"("organization_id");

-- AddForeignKey
ALTER TABLE "workspace_provider_configs" ADD CONSTRAINT "workspace_provider_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

