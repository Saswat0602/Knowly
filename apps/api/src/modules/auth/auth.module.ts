import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { WorkspaceAuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { ApiKeyService } from './api-key.service';
import { ApiKeyController } from './api-key.controller';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [AuthController, ApiKeyController],
  providers: [AuthService, ApiKeyService, WorkspaceAuthGuard, RolesGuard],
  exports: [AuthService, ApiKeyService, WorkspaceAuthGuard, RolesGuard],
})
export class AuthModule {}
