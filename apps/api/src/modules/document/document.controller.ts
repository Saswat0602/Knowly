import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiConsumes,
  ApiBody,
  ApiResponse,
} from '@nestjs/swagger';
import { DocumentService } from './document.service';
import { UploadDocumentDto } from './document.dto';

@ApiTags('Documents')
@Controller('documents')
export class DocumentController {
  constructor(private readonly documentService: DocumentService) {}

  @Post('upload')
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
  ) {
    return this.documentService.upload(file, dto);
  }

  @Get('knowledge-base/:kbId')
  @ApiOperation({ summary: 'List all documents in a knowledge base' })
  async listByKb(@Param('kbId') kbId: string) {
    return this.documentService.listByKnowledgeBase(kbId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get document details by ID' })
  async getById(@Param('id') id: string) {
    return this.documentService.findById(id);
  }

  @Get(':id/chunks')
  @ApiOperation({ summary: 'Get all processed chunks for a document' })
  async getChunks(@Param('id') id: string) {
    return this.documentService.getChunks(id);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a document and its stored file' })
  async delete(@Param('id') id: string) {
    return this.documentService.delete(id);
  }
}

