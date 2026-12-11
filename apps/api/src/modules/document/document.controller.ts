import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  Body,
  Req,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  Optional,
} from '@nestjs/common';
import type { Request } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiConsumes,
  ApiBody,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { UserRole } from '@knowly/shared';
import { DocumentService } from './document.service';
import { UpdateDocumentAclDto, UploadDocumentDto } from './document.dto';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditService } from '../audit/audit.service';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

@ApiTags('Documents')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard, ThrottlerGuard)
@Controller('documents')
export class DocumentController {
  constructor(
    private readonly documentService: DocumentService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  @Post('upload')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Upload a document (PDF, DOCX, TXT) and store on disk/storage' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'knowledgeBaseId'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Document file (PDF, DOCX, TXT, MD)',
        },
        knowledgeBaseId: {
          type: 'string',
          description: 'ID of the target knowledge base',
        },
        title: {
          type: 'string',
          description: 'Optional custom title',
        },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Document uploaded and registered successfully' })
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadDocumentDto,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const doc = await this.documentService.upload(file, dto, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'document.upload', 'document', doc.id, {
      title: doc.title,
      knowledgeBaseId: doc.knowledgeBaseId,
    });
    return doc;
  }

  @Get('knowledge-base/:kbId')
  @ApiOperation({ summary: 'List all documents in a knowledge base visible to the caller role' })
  async listByKb(@Param('kbId') kbId: string, @Workspace() workspace: WorkspaceContext) {
    return this.documentService.listByKnowledgeBase(
      kbId,
      workspace.organizationId,
      workspace.role,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document details by ID' })
  async getById(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.documentService.findById(id, workspace.organizationId, workspace.role);
  }

  @Get(':id/chunks')
  @ApiOperation({ summary: 'Get all processed chunks for a document' })
  async getChunks(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.documentService.getChunks(id, workspace.organizationId, workspace.role);
  }

  @Patch(':id/acl')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Update document allowedRoles ACLs (OWNER/ADMIN only)' })
  async updateAcl(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentAclDto,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const doc = await this.documentService.updateAcl(id, dto.allowedRoles, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'document.acl.update', 'document', id, {
      allowedRoles: dto.allowedRoles,
    });
    return doc;
  }

  @Post(':id/retry')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Retry ingestion for a failed or pending document' })
  async retry(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.documentService.retryIngestion(id, workspace.organizationId);
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Delete a document, its stored file, and its indexed vectors' })
  async delete(
    @Param('id') id: string,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const res = await this.documentService.delete(id, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'document.delete', 'document', id);
    return res;
  }
}

