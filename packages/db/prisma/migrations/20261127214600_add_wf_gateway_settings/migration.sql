-- AlterTable
ALTER TABLE "wf_settings" ADD COLUMN     "gatewayBaseUrl" TEXT,
ADD COLUMN     "gatewayJwtAudience" TEXT,
ADD COLUMN     "gatewayJwtIssuer" TEXT;

