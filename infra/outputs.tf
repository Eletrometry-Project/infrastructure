output "queue_url" { value = aws_sqs_queue.telemetry.url }
output "dlq_url" { value = aws_sqs_queue.dlq.url }
output "db_endpoint" { value = aws_db_instance.mysql.address }
output "consumer_instance_id" { value = aws_instance.consumer.id }
output "consumer_public_ip" { value = aws_instance.consumer.public_ip }
output "runtime_config" { value = jsondecode(local.runtime_config) }
output "lab" {
  description = "Informacoes usadas por lab.ps1; nenhum segredo e exibido."
  value = {
    aws_profile               = var.aws_profile
    aws_region                = var.aws_region
    account_id                = var.aws_account_id
    consumer_public_ip        = aws_instance.consumer.public_ip
    consumer_instance_id      = aws_instance.consumer.id
    observability_instance_id = aws_instance.observability.id
    grafana_url               = "http://${aws_lb.grafana.dns_name}"
    neo4j_browser_url         = "http://${aws_eip.observability.public_ip}:7474/browser/"
    neo4j_bolt_url            = "bolt://${aws_eip.observability.public_ip}:7687"
    target_group_arn          = aws_lb_target_group.grafana.arn
    frontend_instance_id      = aws_instance.frontend.id
    frontend_private_ip       = aws_instance.frontend.private_ip
    frontend_public_ip        = aws_eip.frontend.public_ip
    grafana_private_ip        = aws_instance.observability.private_ip
    portal_reader_parameter   = aws_ssm_parameter.portal_reader.name
    portal_url                = "https://${aws_eip.frontend.public_ip}"
    generated_key             = local.generate_ssh_key
    iot_sqs_role_arn          = local.iot_sqs_role_arn
  }
}
output "next_step" { value = "As EC2 podem estar instalando. Na pasta do projeto: .\\lab.ps1 status; depois .\\lab.ps1 testar" }
