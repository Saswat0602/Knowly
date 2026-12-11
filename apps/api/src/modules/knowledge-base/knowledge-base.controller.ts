import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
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

@ApiTags('Knowledge Bases')
@ApiBearerAuth()
@UseGuards(WorkspaceAuthGuard, RolesGuard)
@Controller('knowledge-bases')
export class KnowledgeBaseController {
  constructor(private readonly kbService: KnowledgeBaseService) {}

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
  ) {
    const parsed = createKnowledgeBaseSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.errors[0]?.message || 'Invalid knowledge base payload');
    }
    return this.kbService.create(parsed.data, workspace.organizationId);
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
  async generateShareToken(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.kbService.generateShareToken(id, workspace.organizationId);
  }

  @Delete(':id/share-token')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Revoke the public widget share token for this knowledge base' })
  async revokeShareToken(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.kbService.revokeShareToken(id, workspace.organizationId);
  }

  @Delete(':id')
  @Roles(UserRole.OWNER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Delete a knowledge base, its files, and its ChromaDB collection' })
  async delete(@Param('id') id: string, @Workspace() workspace: WorkspaceContext) {
    return this.kbService.delete(id, workspace.organizationId);
  }
}

