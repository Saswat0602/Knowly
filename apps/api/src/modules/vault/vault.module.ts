import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CryptoVaultService } from './crypto-vault.service';
import { VaultService } from './vault.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [PrismaModule],
  controllers: [VaultController],
  providers: [CryptoVaultService, VaultService],
  exports: [CryptoVaultService, VaultService],
})
export class VaultModule {}

