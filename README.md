# Koyn — Smart Contract (ERC-721)

> **Trabalho de Conclusão de Curso — Universidade Positivo 2026**  
> Albrecht Thomas · Felipe Ribeiro · Felipe Tsuchiya · Kleyton Klein Porto · Vinicius Cruz  
> Orientador: Prof. Marlon André Peron Generoso

Sistema de ingressos para eventos baseado em NFTs (ERC-721) na rede Ethereum Sepolia.  
**Um ingresso = um NFT.** Anti-cambismo via teto de preço e royalty automático na revenda.

---

## 📄 Contrato Deployado — Sepolia

| | |
|---|---|
| **Endereço** | `0x998B81b2DA9677e84B892d0A02Aa2c4238676CD6` |
| **Rede** | Ethereum Sepolia (testnet) |
| **Etherscan** | https://sepolia.etherscan.io/address/0x998B81b2DA9677e84B892d0A02Aa2c4238676CD6 |
| **Deploy** | 2026-06-02 |
| **platformWallet** | `0x56Ce16895cc00Db034151E940EbFd5Bb5013d1C1` (carteira da plataforma Koyn) |
| **platformFeeBps** | `200` (2% por ingresso vendido) |

---

## 🏗️ Stack

| Tecnologia | Versão |
|---|---|
| Solidity | 0.8.24 |
| OpenZeppelin Contracts | v5.6.1 |
| Hardhat | 2.22.0 |
| Node.js | 18+ |
| Rede | Ethereum Sepolia via Alchemy |

---

## ✨ Funcionalidades do Contrato

### Criação de Eventos
```solidity
createEvent(string name, uint256 maxTickets, uint256 ticketPrice,
            uint256 maxResalePrice, uint256 royaltyBps)
```
- O organizador define capacidade máxima, preço, teto de revenda e royalty
- `royaltyBps`: percentual em basis points (ex: `1000` = 10%)
- `maxResalePrice`: `0` desabilita o teto

### Compra de Ingresso (Mint)
```solidity
mintTicket(uint256 eventId, string memory tokenURI)
```
- Emite um NFT ERC-721 para o comprador
- Valida capacidade máxima e valor enviado
- Devolve troco automaticamente

### Revenda Anti-Cambismo
```solidity
listForResale(uint256 tokenId, uint256 price)   // anuncia
buyResaleTicket(uint256 tokenId)                 // compra
cancelResaleListing(uint256 tokenId)             // cancela
```
- `listForResale` reverte se `price > maxResalePrice`
- Royalty calculado automaticamente e enviado ao organizador em cada revenda

### Validação na Entrada
```solidity
isTicketValid(uint256 tokenId) → bool
```
- Verifica se o NFT existe e pertence a uma carteira válida
- Usado pelo backend no fluxo de validação via QR Code JWT

---

## 🧪 Testes

**20/20 passando** com 100% de cobertura do contrato.

```bash
npm install
npx hardhat test
```

```
  KoynTicket
    ✓ deve criar um evento corretamente
    ✓ deve mintar um ingresso para um evento
    ✓ não deve mintar além da capacidade máxima
    ✓ deve listar ingresso para revenda
    ✓ deve comprar ingresso em revenda com royalty correto
    ✓ deve cancelar anúncio de revenda
    ✓ não deve revender acima do teto de preço
    ✓ deve devolver troco ao comprador
    ✓ deve proteger contra re-entrada (ReentrancyGuard)
    ✓ deve bloquear transferências diretas
    ... (10 testes adicionais)

  20 passing (~5s)
```

---

## 🚀 Deploy (novo ambiente)

```bash
# 1. Instalar dependências
npm install

# 2. Configurar variáveis de ambiente
cp .env.example .env
# Editar .env com PRIVATE_KEY, SEPOLIA_RPC_URL e ETHERSCAN_API_KEY

# 3. Fazer deploy na Sepolia
npx hardhat run scripts/deploy.js --network sepolia

# 4. (Opcional) Verificar no Etherscan
npx hardhat verify --network sepolia <ENDEREÇO_DO_CONTRATO>
```

O endereço do contrato é salvo automaticamente em `deployment.json`.

---

## 📁 Estrutura

```
koyn-blockchain/
├── contracts/
│   └── KoynTicket.sol       # Contrato principal ERC-721
├── test/
│   └── KoynTicket.test.js   # 20 testes unitários
├── scripts/
│   └── deploy.js            # Script de deploy
├── hardhat.config.js        # Configuração Hardhat + Sepolia
├── deployment.json          # Endereço do contrato deployado
└── .env.example             # Modelo de variáveis de ambiente
```

---

## 🔗 Repositórios Relacionados

| Camada | Repositório |
|---|---|
| **Smart Contract (este)** | https://github.com/Tkporto/koyn-blockchain-smartcontract |
| **Backend Flask** | https://github.com/agoecking/TCCBackend |
| **Frontend React** | https://github.com/felipetsuchiya/bilheteria-front |

---

## 📜 Licença

ISC — Projeto acadêmico (TCC Universidade Positivo 2026)
