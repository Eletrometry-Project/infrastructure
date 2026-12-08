output "bucket_name" {
  value = terraform_data.rules.output
}

output "function_name" {
  value = aws_lambda_function.compiler.function_name
}

output "log_group" {
  value = aws_cloudwatch_log_group.lambda.name
}

output "failure_queue_url" {
  value = aws_sqs_queue.failures.url
}

# Apenas exemplo para administrador autorizado; este modulo nao altera IAM.
output "role_policy_example" {
  value = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObjectVersion"]
        Resource = ["${local.bucket_arn}/entrada/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["s3:PutObject"]
        Resource = ["${local.bucket_arn}/saida/*", "${local.bucket_arn}/erros/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["arn:aws:logs:${var.region}:${var.account_id}:log-group:/aws/lambda/${var.name}:*"]
      },
      {
        Effect   = "Allow"
        Action   = ["sqs:SendMessage"]
        Resource = [aws_sqs_queue.failures.arn]
      }
    ]
  })
}
