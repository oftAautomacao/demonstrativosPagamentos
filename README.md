# Painel de Demonstrativos de Pagamento

Aplicação local que percorre automaticamente a pasta configurada, localiza arquivos `relatorio_*.txt`, elimina duplicidades e apresenta as informações financeiras em tela.

## Como iniciar

1. Tenha o Node.js 18 ou superior instalado.
2. Dê dois cliques em `Iniciar Painel.bat`.

Como alternativa, abra o PowerShell nesta pasta e execute `npm run dev`. O navegador será aberto automaticamente em `http://127.0.0.1:4173`.

Para visualizar os relatórios, não é necessário instalar pacotes do Node.js. Crie um arquivo local chamado `.reports-root` na raiz do projeto e informe nele o caminho completo da pasta de relatórios. Esse arquivo é ignorado pelo Git. Como alternativa, defina a variável `REPORTS_ROOT` antes de iniciar a aplicação.

Para usar a leitura do Excel no **Início** e a aba **Ajuste TUSS**, instale também Python 3.11 ou superior e execute uma vez:

```powershell
python -m pip install -r requirements.txt
```

## O que o painel exibe

- O **Início** abre na aba **Planilha**, em modo somente leitura, no mês e ano atuais pelo horário de Brasília. A grade usa as larguras, as cores e os formatos salvos nos arquivos `demonstrativos de Pagamento AAAA.xlsx` da subpasta `demonstrativos de Pagamento anual`.
- A **Visão geral** mantém os gráficos e filtros. Use **Recolher menu lateral** para ganhar espaço horizontal.
- Na **Tesouraria**, **Importar extrato** abre a seleção de arquivos. Depois da seleção, o painel processa os arquivos em sequência e volta para **Informações importadas** com a tabela atualizada;
- Em **Informações importadas**, os seletores de ano e mês organizam os lançamentos pela data do pagamento;
- Coluna **Creditado** com identificação visual do Bradesco ou Banco do Brasil usando as imagens locais do projeto;
- Extração de cada crédito `PGTO.SINISTRO AP/CERTIF.` como pagamento Bradesco, inclusive quando há vários créditos no mesmo dia;
- Reconhecimento das variações e nomes truncados dos convênios, mantendo `CX Assistência` sem tentar atribuí-la a um plano desconhecido;
- Consolidação por plano e data apenas quando o banco apresenta um mesmo pagamento fragmentado (Sulamerica e Intermédica/Notre Dame);
- Evidências encontradas no extrato para conferência de cada convênio identificado e arquivamento automático dos PDFs em `C:\Users\Master\OneDrive\Documentos\OFT\Claude\DemonstPagProjeto\demonstrativos de Pagamento anual\Extratos\AAAA_MM_MÊS`;
- Salvamento automático dos pagamentos no Firebase Realtime Database em `/OFT/Faturamento/Tesouraria/{plano}/{aaaa-mm-dd}/{banco}/valorExtrato`; Bradesco e Banco do Brasil ficam como fontes complementares, enquanto o reenvio limpa e substitui somente os registros do mesmo banco e mês; quando há mais de um pagamento do mesmo plano, banco e data, são usados `valorExtrato2`, `valorExtrato3` e assim por diante;
- Carregamento automático, ao abrir a Tesouraria, de todos os pagamentos já armazenados no Firebase de teste;
- Na Tesouraria, todos os pagamentos exibem uma caneta para editar o nome do plano; o nome editado fica associado somente àquele pagamento no Firebase, sem alterar data, banco ou valor;
- Navegação de competência no cabeçalho, com mês e ano juntos e setas que percorrem somente os períodos encontrados nos relatórios;
- Os relatórios são carregados automaticamente na abertura da página, sem contador, caminho da pasta ou botão de atualização no menu lateral;
- Lista automática dos planos disponíveis na competência escolhida;
- Caberj e Caberj Integral são reconhecidos como convênios distintos, inclusive quando a pasta utiliza o nome `CaberjIntegral`;
- Fio Saúde é exibido de forma padronizada nas telas mesmo quando a pasta ou os controles utilizam `FioSaude` ou `Fio Saude`;
- Na aba **Demonstrativo**, a tabela **Descrição do Pagamento** aceita largura fixa, barras, caixas Unicode, ponto e vírgula e tabulação; se o alinhamento visual falhar, as colunas financeiras são corrigidas pelos valores monetários completos sem remover o parser original;
- Na aba **Configuração**, as colunas de data e hora do download são bloqueadas e acompanham a `Data Desejada`: Sulamerica e Intermédica no dia 20, Fio Saúde/Itaú/Porto Seguro no dia 25, Caberj/Caberj Integral no dia 1º do mês seguinte, além de **Varredura Anterior** no dia 1º às 02:00 e **Tesouraria** no dia 2 às 07:00; as datas ficam em `/faturamento/demonstrativos/painelControl/AbaConfiguracao/informacao1` e os horários em `/faturamento/demonstrativos/painelControl/AbaConfiguracao/informacao2` no Firebase de teste;
- Lista suspensa de planos e configuração lateral da `Data Desejada`, organizadas em um único painel, com leitura e salvamento automático do mês/ano diretamente no campo `DATA DESEJADA:` do `Relatorio Controle.txt`, sem alterar o restante do arquivo;
- Nome do plano e relatório de demonstrativos de pagamento;
- Tela inicial simplificada com pagamentos agrupados por data e somatório total;
- Tabela de demonstrativos de conta médica como informação principal;
- Aba “Relatório completo” com análise automática local das seções e campos variáveis do TXT;
- Texto original do arquivo para conferência;
- Detecção de cópias idênticas do mesmo relatório.
- Aba “Ajuste TUSS” que compara `Ajuste Codigo Tuss.xslx` com todas as colunas `TUSS` dos demonstrativos XLSX, XLSM ou PDF da competência (a extensão convencional `.xlsx` também é aceita);
- Quando a tabela de ajuste possui a coluna `Valor`, a troca também exige coincidência com `Valor`, `Valor Informado` ou `Valor Liberado` na mesma linha do demonstrativo;
- Se `Valor` estiver vazio ou a coluna não existir na tabela de ajuste, a troca considera somente `Valor Atual` e `Novo Código`;
- Também são reconhecidos demonstrativos cuja pasta se chama `Demonstrativo XSLX`; nesses arquivos, a coluna `Valor` pode ser usada na comparação;
- Situação de cada arquivo na aba de ajuste: corrigido, pendente ou sem ajuste necessário;
- Criação de cópias com os nomes originais na pasta `TUSS Corrigidos`, sem alterar os demonstrativos de origem.

## Executável externo do Ajuste TUSS

O arquivo `Ajustar TUSS.exe` deve ficar na pasta raiz que contém todos os planos. Ao executá-lo, o programa:

1. Percorre automaticamente todos os planos e competências;
2. Processa somente os planos que possuem `Ajuste Codigo Tuss.xslx` (ou a variante `.xlsx`);
3. Ignora planos sem tabela de ajuste, sem criar arquivos ou apresentar erro;
4. Corrige os demonstrativos pendentes e preserva os originais;
5. Exibe uma mensagem com o resumo geral da operação.

O executável é autônomo: o Python e as dependências necessárias estão incluídos no próprio arquivo.

## Testes

Execute `npm test` para validar a leitura dos relatórios e a preservação das seções variáveis.

Na aba Guias, cada formato mensal novo deve ser aceito junto com os formatos anteriores. Ao adaptar a leitura, mantenha os testes existentes e acrescente um exemplo fictício que reproduza a estrutura nova. Confira as datas de pagamento, as colunas, as linhas, os totais e a contagem de nomes distintos.

Se for útil recorrer a uma IA para identificar um formato novo, use somente o cabeçalho e exemplos fictícios que preservem o espaçamento e os separadores. Valide a regra de leitura com os testes antes de incorporá-la ao programa.
