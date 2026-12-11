-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "connector_id" TEXT,
ADD COLUMN     "content_checksum" TEXT,
ADD COLUMN     "source_url" TEXT;

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['rag:read', 'rag:write', 'mcp:read', 'docs:write']::TEXT[],
    "last_used_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mcp_server_connections" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "transport_type" TEXT NOT NULL DEFAULT 'streamable_http',
    "url" TEXT NOT NULL,
    "headers_json" JSONB,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_synced_tools" JSONB,
    "last_error" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mcp_server_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "data_connectors" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "knowledge_base_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'WEB_URL',
    "config" JSONB NOT NULL DEFAULT '{}',
    "sync_cron" TEXT,
    "status" TEXT NOT NULL DEFAULT 'IDLE',
    "last_error" TEXT,
    "last_sync_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_connectors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_key_hash_key" ON "api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "api_keys_organization_id_idx" ON "api_keys"("organization_id");

-- CreateIndex
CREATE INDEX "mcp_server_connections_organization_id_idx" ON "mcp_server_connections"("organization_id");

-- CreateIndex
CREATE INDEX "data_connectors_organization_id_idx" ON "data_connectors"("organization_id");

-- CreateIndex
CREATE INDEX "data_connectors_knowledge_base_id_idx" ON "data_connectors"("knowledge_base_id");

-- CreateIndex
CREATE INDEX "documents_connector_id_idx" ON "documents"("connector_id");

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_connector_id_fkey" FOREIGN KEY ("connector_id") REFERENCES "data_connectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mcp_server_connections" ADD CONSTRAINT "mcp_server_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_connectors" ADD CONSTRAINT "data_connectors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_connectors" ADD CONSTRAINT "data_connectors_knowledge_base_id_fkey" FOREIGN KEY ("knowledge_base_id") REFERENCES "knowledge_bases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
