-- CreateTable
CREATE TABLE "wf_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "textModel" TEXT,
    "imageModel" TEXT,
    "videoModel" TEXT,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "wf_settings_pkey" PRIMARY KEY ("id")
);

