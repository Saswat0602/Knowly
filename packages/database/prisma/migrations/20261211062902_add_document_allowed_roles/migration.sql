-- AlterTable
ALTER TABLE "documents" ADD COLUMN     "allowed_roles" TEXT[] DEFAULT ARRAY['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']::TEXT[];

