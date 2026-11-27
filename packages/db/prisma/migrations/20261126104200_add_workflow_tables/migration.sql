-- CreateTable
CREATE TABLE "wf_templates" (
    "id" TEXT NOT NULL,
    "slug" TEXT,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "formatType" TEXT NOT NULL,
    "scenarioType" TEXT NOT NULL,
    "systemPrompt" TEXT NOT NULL,
    "inputSchema" JSONB,
    "outputSchema" JSONB,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wf_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wf_campaigns" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "templateId" TEXT,
    "productName" TEXT NOT NULL,
    "productContext" TEXT NOT NULL,
    "customInstructions" TEXT,
    "tone" TEXT,
    "language" TEXT NOT NULL DEFAULT 'zh',
    "targetPlatforms" TEXT[] DEFAULT ARRAY['x', 'youtube']::TEXT[],
    "sourceProjectId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wf_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wf_media_assets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "origin" TEXT NOT NULL DEFAULT 'user_upload',
    "assetRole" TEXT NOT NULL,
    "r2Key" TEXT NOT NULL,
    "publicUrl" TEXT NOT NULL,
    "fileName" TEXT,
    "mimeType" TEXT NOT NULL,
    "fileSize" BIGINT NOT NULL,
    "durationSec" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "aiPrompt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wf_media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wf_generation_runs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "parentRunId" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'fresh',
    "targetPlatform" TEXT,
    "instruction" TEXT,
    "taskType" TEXT NOT NULL DEFAULT 'copywriting',
    "modelId" TEXT NOT NULL,
    "externalTaskId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'running',
    "inputSnapshot" JSONB,
    "rawOutput" JSONB,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wf_generation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wf_publish_targets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "generationRunId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "adaptedContent" JSONB NOT NULL,
    "deliveryMode" TEXT NOT NULL DEFAULT 'manual_export',
    "status" TEXT NOT NULL DEFAULT 'ready_to_export',
    "externalPostUrl" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wf_publish_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "wf_templates_slug_key" ON "wf_templates"("slug");

-- CreateIndex
CREATE INDEX "wf_templates_userId_idx" ON "wf_templates"("userId");

-- CreateIndex
CREATE INDEX "wf_templates_formatType_scenarioType_idx" ON "wf_templates"("formatType", "scenarioType");

-- CreateIndex
CREATE INDEX "wf_templates_isSystem_idx" ON "wf_templates"("isSystem");

-- CreateIndex
CREATE INDEX "wf_campaigns_userId_updatedAt_idx" ON "wf_campaigns"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "wf_campaigns_templateId_idx" ON "wf_campaigns"("templateId");

-- CreateIndex
CREATE INDEX "wf_campaigns_status_idx" ON "wf_campaigns"("status");

-- CreateIndex
CREATE INDEX "wf_media_assets_userId_idx" ON "wf_media_assets"("userId");

-- CreateIndex
CREATE INDEX "wf_media_assets_campaignId_idx" ON "wf_media_assets"("campaignId");

-- CreateIndex
CREATE INDEX "wf_generation_runs_userId_idx" ON "wf_generation_runs"("userId");

-- CreateIndex
CREATE INDEX "wf_generation_runs_campaignId_createdAt_idx" ON "wf_generation_runs"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "wf_generation_runs_parentRunId_idx" ON "wf_generation_runs"("parentRunId");

-- CreateIndex
CREATE INDEX "wf_publish_targets_userId_idx" ON "wf_publish_targets"("userId");

-- CreateIndex
CREATE INDEX "wf_publish_targets_campaignId_platform_idx" ON "wf_publish_targets"("campaignId", "platform");

-- CreateIndex
CREATE INDEX "wf_publish_targets_generationRunId_idx" ON "wf_publish_targets"("generationRunId");

-- AddForeignKey
ALTER TABLE "wf_campaigns" ADD CONSTRAINT "wf_campaigns_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "wf_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wf_media_assets" ADD CONSTRAINT "wf_media_assets_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "wf_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wf_generation_runs" ADD CONSTRAINT "wf_generation_runs_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "wf_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wf_generation_runs" ADD CONSTRAINT "wf_generation_runs_parentRunId_fkey" FOREIGN KEY ("parentRunId") REFERENCES "wf_generation_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wf_publish_targets" ADD CONSTRAINT "wf_publish_targets_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "wf_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wf_publish_targets" ADD CONSTRAINT "wf_publish_targets_generationRunId_fkey" FOREIGN KEY ("generationRunId") REFERENCES "wf_generation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

