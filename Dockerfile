FROM mcr.microsoft.com/dotnet/sdk:8.0 AS rage-build
WORKDIR /src
COPY tools ./tools
RUN dotnet publish tools/rage-tool/rage-tool.csproj -c Release -r linux-x64 --self-contained true -p:PublishSingleFile=true -o /out

FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
COPY --from=rage-build /out/rage-tool /app/tools/bin/rage-tool
RUN chmod +x /app/tools/bin/rage-tool
ENV NODE_ENV=production
CMD ["npm", "start"]
