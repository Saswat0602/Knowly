import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { KnowledgeBaseService } from './knowledge-base.service';
import {
  createKnowledgeBaseSchema,
  updateKnowledgeBaseSchema,
  CreateKnowledgeBaseInput,
  UpdateKnowledgeBaseInput,
  UserRole,
} from '@knowly/shared';
import { WorkspaceAuthGuard, Workspace, WorkspaceContext } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuditService } from '../audit/audit.service';

@ApiTags('Knowledge Bases')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('knowledge-bases')
export class KnowledgeBaseController {
  constructor(
    private readonly kbService: KnowledgeBaseService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all knowledge bases for the current workspace' })
  async listAll(@Workspace() workspace: WorkspaceContext) {
    return this.kbService.list(workspace.organizationId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get knowledge base details by ID' })
  async getById(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.kbService.findById(id, workspace.organizationId);
  }

  @Post()
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Create a new knowledge base' })
  async create(
    @Body() body: CreateKnowledgeBaseInput,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const parsed = createKnowledgeBaseSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.errors[0]?.message || 'Invalid knowledge base payload');
    }
    const kb = await this.kbService.create(parsed.data, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'kb.create', 'knowledge_base', kb.id, {
      name: kb.name,
    });
    return kb;
  }

  @Patch(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Update a knowledge base name or description' })
  async update(
    @Param('id') id: string,
    @Body() body: UpdateKnowledgeBaseInput,
    @Workspace() workspace: WorkspaceContext,
  ) {
    const parsed = updateKnowledgeBaseSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.errors[0]?.message || 'Invalid update payload');
    }
    return this.kbService.update(id, parsed.data, workspace.organizationId);
  }

  @Post(':id/share-token')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Generate or rotate a public widget share token for this knowledge base' })
  async generateShareToken(
    @Param('id') id: string,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const kb = await this.kbService.generateShareToken(id, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'kb.share_token.generate', 'knowledge_base', id);
    return kb;
  }

  @Delete(':id/share-token')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Revoke the public widget share token for this knowledge base' })
  async revokeShareToken(
    @Param('id') id: string,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const kb = await this.kbService.revokeShareToken(id, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'kb.share_token.revoke', 'knowledge_base', id);
    return kb;
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Delete a knowledge base, its files, and its ChromaDB collection' })
  async delete(
    @Param('id') id: string,
    @Workspace() workspace: WorkspaceContext,
    @Req() req: Request,
  ) {
    const res = await this.kbService.delete(id, workspace.organizationId);
    this.auditService?.recordFromRequest(workspace, req, 'kb.delete', 'knowledge_base', id);
    return res;
  }
}

